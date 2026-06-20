import shutil
import tempfile
import unittest
from itertools import count
from pathlib import Path

from execution_pass import run_execution_pass
from memory_gate import make_node_cli_memory_gate
from memory_producer import make_node_cli_memory_producer


PROJECT_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = PROJECT_ROOT.parent
OKF_CLI = str(REPO_ROOT / "okf-memory" / "src" / "cli.js")
HAS_NODE = shutil.which("node") is not None


class SequenceDispatcher:
    def __init__(self, responses_by_task):
        self.responses_by_task = {k: list(v) for k, v in responses_by_task.items()}

    def __call__(self, payload):
        task_id = payload["task"]["id"]
        queue = self.responses_by_task.get(task_id)
        if not queue:
            raise AssertionError(f"No response configured for task {task_id}")
        return queue.pop(0)


def registry():
    return [
        {"id": 1, "name": "designer", "role": "designer", "instructions": "Design.", "constraints": [], "toolsets": ["file"], "skills": [], "enabled": True},
        {"id": 2, "name": "engineer", "role": "engineer", "instructions": "Build.", "constraints": [], "toolsets": ["file"], "skills": [], "enabled": True},
        {"id": 3, "name": "reviewer", "role": "reviewer", "instructions": "Review.", "constraints": [], "toolsets": ["file"], "skills": [], "enabled": True},
    ]


def demo_graph(design_derived_from=("briefs/demo",)):
    return {
        "version": "alpha.v1",
        "entry_task_id": "write_brief",
        "project": {"title": "Producer Demo", "description": "Build a tiny memory bundle live."},
        "tasks": [
            {
                "id": "write_brief",
                "title": "Write brief",
                "description": "State intent.",
                "assignment_resolution": {"assigned_agent_id": 1, "status": "assigned", "reason": "m"},
                "transitions": {"completed": "write_design"},
                "okf": {"concept_id": "briefs/demo", "type": "Project Brief"},
            },
            {
                "id": "write_design",
                "title": "Write design",
                "description": "Design it.",
                "assignment_resolution": {"assigned_agent_id": 2, "status": "assigned", "reason": "m"},
                "transitions": {"completed": "review", "needs_more_info": "WAIT"},
                "okf": {"concept_id": "designs/demo", "type": "Design Doc", "derived_from": list(design_derived_from)},
            },
            {
                "id": "review",
                "title": "Review design",
                "description": "Approve or bounce.",
                "assignment_resolution": {"assigned_agent_id": 3, "status": "assigned", "reason": "m"},
                "transitions": {"completed": "END", "error": "write_design"},
                "okf": {"concept_id": "reviews/demo.r1", "type": "Review", "targets": ["designs/demo"]},
            },
        ],
    }


def all_completed():
    return SequenceDispatcher(
        {
            "write_brief": [{"status": "completed", "summary": "Stated the intent for the demo."}],
            "write_design": [{"status": "completed", "summary": "Designed the demo from the brief."}],
            "review": [{"status": "completed", "summary": "Reviewed the design and approved it."}],
        }
    )


def monotonic_clock():
    counter = count(1)
    return lambda: f"2026-06-19T00:{next(counter):02d}:00Z"


@unittest.skipUnless(HAS_NODE, "node is required for the okf-memory CLI")
class LiveProducerTests(unittest.TestCase):
    def test_run_builds_its_own_bundle_and_gate_passes_on_it(self):
        with tempfile.TemporaryDirectory() as workspace, tempfile.TemporaryDirectory() as bundle:
            producer = make_node_cli_memory_producer(bundle_dir=bundle, cli_path=OKF_CLI, clock=monotonic_clock())
            gate = make_node_cli_memory_gate(bundle_path_for=lambda _ctx: bundle, cli_path=OKF_CLI)

            result = run_execution_pass(
                project_graph=demo_graph(),
                registry=registry(),
                runtime_state={"workspace_path": workspace, "history": []},
                dispatcher=all_completed(),
                memory_producer=producer,
                memory_gate=gate,
            )

            # The run reached END by passing the gate on output it produced itself.
            self.assertEqual(result["stop_reason"], "end")
            self.assertEqual(result["runtime_state"]["project_status"], "completed")

            # The bundle was materialized live, one concept per task.
            for rel in ("briefs/demo.md", "designs/demo.md", "reviews/demo.r1.md"):
                self.assertTrue((Path(bundle) / rel).exists(), f"missing {rel}")

            # The description came from the live run summary, not a fixture.
            self.assertIn("Designed the demo from the brief.", (Path(bundle) / "designs/demo.md").read_text())

            # And the produced bundle is independently Tier-1 conformant.
            from subprocess import run as srun
            proc = srun(["node", OKF_CLI, "validate", bundle], capture_output=True, text=True)
            self.assertEqual(proc.returncode, 0, msg=proc.stdout)

    def test_broken_provenance_in_own_output_blocks_the_run(self):
        with tempfile.TemporaryDirectory() as workspace, tempfile.TemporaryDirectory() as bundle:
            producer = make_node_cli_memory_producer(bundle_dir=bundle, cli_path=OKF_CLI, clock=monotonic_clock())
            gate = make_node_cli_memory_gate(bundle_path_for=lambda _ctx: bundle, cli_path=OKF_CLI)

            # The design task declares a derived_from that nothing produces.
            result = run_execution_pass(
                project_graph=demo_graph(design_derived_from=("briefs/NOPE",)),
                registry=registry(),
                runtime_state={"workspace_path": workspace, "history": []},
                dispatcher=all_completed(),
                memory_producer=producer,
                memory_gate=gate,
            )

            # The run does NOT complete; the gate caught the broken provenance
            # in the run's own output and rerouted design -> needs_more_info -> WAIT.
            self.assertNotEqual(result["stop_reason"], "end")
            self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
            design_run = next(r for r in result["runtime_state"]["run_log"] if r["task_id"] == "write_design")
            self.assertEqual(design_run["memory_gate"]["gated"], True)


if __name__ == "__main__":
    unittest.main()
