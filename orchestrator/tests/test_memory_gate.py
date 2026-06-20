import json
import shutil
import tempfile
import unittest
from pathlib import Path

from execution_pass import run_execution_pass
from memory_gate import make_node_cli_memory_gate


PROJECT_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = PROJECT_ROOT.parent
FIXTURES_ROOT = PROJECT_ROOT / "fixtures"
WORKSPACE_PATH = str(FIXTURES_ROOT / "workspace-smoke")
OKF_CLI = REPO_ROOT / "okf-memory" / "src" / "cli.js"
REFERENCE_BUNDLE = REPO_ROOT / "okf-memory" / "bundles" / "ctg-api-client"
HAS_NODE = shutil.which("node") is not None


def load_json(path: Path):
    return json.loads(path.read_text())


class SequenceDispatcher:
    def __init__(self, responses_by_task):
        self.responses_by_task = {k: list(v) for k, v in responses_by_task.items()}

    def __call__(self, payload):
        task_id = payload["task"]["id"]
        queue = self.responses_by_task.get(task_id)
        if not queue:
            raise AssertionError(f"No response configured for task {task_id}")
        return queue.pop(0)


def smoke_registry():
    return [
        {"id": 2, "name": "python-engineer", "role": "engineer", "instructions": "Implement.", "constraints": [], "toolsets": ["file"], "skills": [], "enabled": True},
        {"id": 3, "name": "code-reviewer", "role": "reviewer", "instructions": "Review.", "constraints": [], "toolsets": ["file"], "skills": [], "enabled": True},
    ]


def smoke_graph():
    return {
        "version": "alpha.v1",
        "entry_task_id": "implement",
        "project": {"title": "Gate Smoke", "description": "Exercise the memory gate."},
        "tasks": [
            {
                "id": "implement",
                "title": "Implement feature",
                "description": "Modify the workspace.",
                "assignment_resolution": {"assigned_agent_id": 2, "status": "assigned", "reason": "match"},
                "transitions": {"completed": "review", "needs_more_info": "WAIT"},
            },
            {
                "id": "review",
                "title": "Review implementation",
                "description": "Approve or request changes.",
                "assignment_resolution": {"assigned_agent_id": 3, "status": "assigned", "reason": "match"},
                "transitions": {"error": "implement", "completed": "END"},
            },
        ],
    }


def smoke_state():
    return {"workspace_path": WORKSPACE_PATH, "history": []}


class MemoryGateHookTests(unittest.TestCase):
    """The execution-loop hook itself, with pure-Python stub gates (no Node)."""

    def test_noop_gate_is_byte_for_byte_identical_to_ungated_run(self):
        fixture_dir = FIXTURES_ROOT / "execution-multistep-alpha"
        common = dict(
            project_graph=load_json(fixture_dir / "project-graph.fixture.json"),
            registry=load_json(fixture_dir / "registry.fixture.json"),
            runtime_state=load_json(fixture_dir / "runtime-state.fixture.json"),
        )
        responses = load_json(fixture_dir / "responses.fixture.json")
        expected = load_json(fixture_dir / "expected-output.fixture.json")

        ungated = run_execution_pass(dispatcher=SequenceDispatcher(responses), **common)
        gated = run_execution_pass(
            dispatcher=SequenceDispatcher(responses),
            memory_gate=lambda _ctx: {"status": None, "gated": False},
            **common,
        )

        self.assertEqual(ungated, expected)
        self.assertEqual(gated, expected)  # a passing gate leaves no trace

    def test_gate_override_reroutes_completed_to_remediation(self):
        # Gate vetoes the implement task's 'completed', forcing needs_more_info -> WAIT.
        def veto_implement(context):
            if context["task_id"] == "implement" and context["proposed_status"] == "completed":
                return {"status": "needs_more_info", "gated": True, "reason": "2 memory conformance error(s)"}
            return {"status": None, "gated": False}

        dispatcher = SequenceDispatcher(
            {"implement": [{"status": "completed", "summary": "Implemented the feature."}]}
        )
        result = run_execution_pass(
            project_graph=smoke_graph(),
            registry=smoke_registry(),
            runtime_state=smoke_state(),
            dispatcher=dispatcher,
            memory_gate=veto_implement,
        )

        self.assertEqual(result["stop_reason"], "wait")
        self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
        history = result["runtime_state"]["history"]
        self.assertEqual(history[-1]["to_status"], "needs_more_info")
        run_log = result["runtime_state"]["run_log"][-1]
        self.assertEqual(run_log["memory_gate"]["gated"], True)
        self.assertEqual(run_log["validated_result"]["status"], "needs_more_info")
        self.assertIn("[memory gate:", history[-1]["summary"])

    def test_gate_exception_does_not_crash_run_and_is_recorded(self):
        def boom(_context):
            raise RuntimeError("node exploded")

        dispatcher = SequenceDispatcher(
            {
                "implement": [{"status": "completed", "summary": "Implemented."}],
                "review": [{"status": "completed", "summary": "Approved."}],
            }
        )
        result = run_execution_pass(
            project_graph=smoke_graph(),
            registry=smoke_registry(),
            runtime_state=smoke_state(),
            dispatcher=dispatcher,
            memory_gate=boom,
        )

        # Fail-open: the run still completes; the gate error is recorded.
        self.assertEqual(result["stop_reason"], "end")
        self.assertEqual(result["runtime_state"]["project_status"], "completed")
        self.assertEqual(result["runtime_state"]["run_log"][0]["memory_gate"]["error"], "node exploded")


@unittest.skipUnless(HAS_NODE, "node is required for the okf-memory CLI adapter")
class NodeCliMemoryGateTests(unittest.TestCase):
    """The real Python -> Node CLI adapter against actual bundles."""

    def test_valid_bundle_passes_silently(self):
        gate = make_node_cli_memory_gate(bundle_path_for=lambda _ctx: str(REFERENCE_BUNDLE), cli_path=str(OKF_CLI))
        decision = gate({"task_id": "implement", "proposed_status": "completed"})
        self.assertIsNone(decision["status"])
        self.assertFalse(decision["gated"])
        self.assertTrue(decision["report"]["valid"])

    def test_invalid_bundle_blocks_with_remediation_status(self):
        with tempfile.TemporaryDirectory() as tmp:
            broken = Path(tmp) / "bundle"
            shutil.copytree(REFERENCE_BUNDLE, broken)
            module_doc = broken / "modules" / "ctg-api-client.md"
            module_doc.write_text(
                module_doc.read_text().replace(
                    "/designs/ctg-api-client.javascript.md",
                    "/designs/ctg-api-client.DELETED.md",
                )
            )
            gate = make_node_cli_memory_gate(bundle_path_for=lambda _ctx: str(broken), cli_path=str(OKF_CLI))
            decision = gate({"task_id": "implement", "proposed_status": "completed"})

        self.assertEqual(decision["status"], "needs_more_info")
        self.assertTrue(decision["gated"])
        self.assertGreaterEqual(len(decision["report"]["errors"]), 1)

    def test_non_advancing_status_is_not_gated(self):
        gate = make_node_cli_memory_gate(bundle_path_for=lambda _ctx: str(REFERENCE_BUNDLE), cli_path=str(OKF_CLI))
        decision = gate({"task_id": "review", "proposed_status": "error"})
        self.assertIsNone(decision["status"])
        self.assertFalse(decision["gated"])


if __name__ == "__main__":
    unittest.main()
