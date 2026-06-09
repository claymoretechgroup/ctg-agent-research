import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from execution_pass import (
    DispatcherFailure,
    dispatch_with_hermes,
    extract_first_json_object,
    render_task_execution_prompt,
    run_execution_pass,
    select_task_context,
)


PROJECT_ROOT = Path(__file__).resolve().parents[1]
FIXTURES_ROOT = PROJECT_ROOT / "fixtures"
WORKSPACE_PATH = str(PROJECT_ROOT / "fixtures" / "workspace-smoke")


def load_json(path: Path):
    return json.loads(path.read_text())


class SequenceDispatcher:
    def __init__(self, responses_by_task):
        self.responses_by_task = {
            task_id: list(values) for task_id, values in responses_by_task.items()
        }

    def __call__(self, payload):
        task_id = payload["task"]["id"]
        queue = self.responses_by_task.get(task_id)
        if not queue:
            raise AssertionError(f"No response configured for task {task_id}")
        return queue.pop(0)


class RecordingDispatcher:
    def __init__(self, responses_by_task):
        self.responses_by_task = {
            task_id: list(values) for task_id, values in responses_by_task.items()
        }
        self.calls = []

    def __call__(self, payload):
        self.calls.append(payload)
        task_id = payload["task"]["id"]
        queue = self.responses_by_task.get(task_id)
        if not queue:
            raise AssertionError(f"No response configured for task {task_id}")
        return queue.pop(0)


class ExecutionPassTests(unittest.TestCase):
    def test_extract_first_json_object_prefers_status_payload_after_noise(self):
        text = (
            "review diff\n"
            "- example snippet with braces { not valid json }\n"
            '{"status":"completed","summary":"ok"}\n'
        )
        self.assertEqual(
            extract_first_json_object(text),
            {"status": "completed", "summary": "ok"},
        )

    def test_extract_first_json_object_skips_empty_object_when_structured_result_exists(self):
        text = "{}\n{\"status\":\"completed\",\"summary\":\"ok\"}\n"
        self.assertEqual(
            extract_first_json_object(text),
            {"status": "completed", "summary": "ok"},
        )

    def make_registry(self):
        return [
            {
                "id": 1,
                "name": "designer",
                "role": "designer",
                "instructions": "Write design docs.",
                "constraints": [],
                "toolsets": ["file"],
                "skills": ["design-doc"],
                "enabled": True,
            },
            {
                "id": 2,
                "name": "python-engineer",
                "role": "engineer",
                "instructions": "Implement Python tasks.",
                "constraints": [],
                "toolsets": ["file", "terminal"],
                "skills": ["implementation", "tests", "spec"],
                "enabled": True,
            },
            {
                "id": 3,
                "name": "code-reviewer",
                "role": "reviewer",
                "instructions": "Review code critically.",
                "constraints": [],
                "toolsets": ["file", "terminal"],
                "skills": [],
                "enabled": True,
            },
        ]

    def make_runtime_state(self):
        return {
            "workspace_path": WORKSPACE_PATH,
            "history": [],
        }

    def make_graph(self):
        return {
            "version": "alpha.v1",
            "entry_task_id": "implement",
            "project": {
                "title": "Execution Smoke",
                "description": "Verify the execution pass loops and stops deterministically.",
            },
            "tasks": [
                {
                    "id": "implement",
                    "title": "Implement feature",
                    "description": "Modify the shared workspace to implement the feature.",
                    "assignment_resolution": {
                        "assigned_agent_id": 2,
                        "status": "assigned",
                        "reason": "Matched implementation task to Python engineer.",
                    },
                    "transitions": {
                        "completed": "review",
                        "needs_more_info": "WAIT",
                    },
                },
                {
                    "id": "review",
                    "title": "Review implementation",
                    "description": "Inspect the shared workspace and request changes if needed.",
                    "assignment_resolution": {
                        "assigned_agent_id": 3,
                        "status": "assigned",
                        "reason": "Matched review task to code reviewer.",
                    },
                    "response_contract": {
                        "semantic_rules": [
                            {
                                "field": "blocking_findings",
                                "condition": "non_empty_list",
                                "force_status": "error",
                            }
                        ]
                    },
                    "transitions": {
                        "error": "implement",
                        "completed": "END",
                    },
                },
            ],
        }

    def make_realistic_multistep_graph(self):
        return {
            "version": "alpha.v1",
            "entry_task_id": "design",
            "project": {
                "title": "Execution Smoke",
                "description": "Verify the execution pass handles a realistic multi-step loop.",
            },
            "tasks": [
                {
                    "id": "design",
                    "title": "Draft design",
                    "description": "Create a design artifact in the shared workspace.",
                    "assignment_resolution": {
                        "assigned_agent_id": 1,
                        "status": "assigned",
                        "reason": "Matched design task to designer.",
                    },
                    "transitions": {
                        "completed": "implement",
                    },
                },
                {
                    "id": "implement",
                    "title": "Implement feature",
                    "description": "Build the feature in the shared workspace.",
                    "assignment_resolution": {
                        "assigned_agent_id": 2,
                        "status": "assigned",
                        "reason": "Matched implementation task to Python engineer.",
                    },
                    "transitions": {
                        "completed": "review",
                        "needs_more_info": "WAIT",
                    },
                },
                {
                    "id": "review",
                    "title": "Review implementation",
                    "description": "Inspect the shared workspace and either approve or request changes.",
                    "assignment_resolution": {
                        "assigned_agent_id": 3,
                        "status": "assigned",
                        "reason": "Matched review task to code reviewer.",
                    },
                    "response_contract": {
                        "semantic_rules": [
                            {
                                "field": "blocking_findings",
                                "condition": "non_empty_list",
                                "force_status": "error",
                            }
                        ]
                    },
                    "transitions": {
                        "error": "revise",
                        "completed": "END",
                    },
                },
                {
                    "id": "revise",
                    "title": "Revise implementation",
                    "description": "Apply review feedback in the shared workspace.",
                    "assignment_resolution": {
                        "assigned_agent_id": 2,
                        "status": "assigned",
                        "reason": "Matched revision task to Python engineer.",
                    },
                    "transitions": {
                        "completed": "review",
                    },
                },
            ],
        }

    def test_happy_path_reaches_end(self):
        dispatcher = SequenceDispatcher(
            {
                "implement": [
                    {
                        "status": "completed",
                        "summary": "Implemented the feature in the shared workspace.",
                    }
                ],
                "review": [
                    {
                        "status": "completed",
                        "summary": "Reviewed the workspace and found no remaining issues.",
                    }
                ],
            }
        )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "end")
        self.assertEqual(result["runtime_state"]["project_status"], "completed")
        self.assertEqual(len(result["runtime_state"]["history"]), 2)

    def test_review_loop_reopens_implementation_and_preserves_feedback_in_history(self):
        dispatcher = RecordingDispatcher(
            {
                "implement": [
                    {
                        "status": "completed",
                        "summary": "Implemented the initial version in the workspace.",
                    },
                    {
                        "status": "completed",
                        "summary": "Addressed review feedback and updated the workspace.",
                    },
                ],
                "review": [
                    {
                        "status": "error",
                        "summary": "Fix SQL injection risk in search endpoint before approval.",
                    },
                    {
                        "status": "completed",
                        "summary": "Reviewed revised implementation and approved it.",
                    },
                ],
            }
        )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "end")
        self.assertEqual(len(result["runtime_state"]["history"]), 4)
        second_implement_payload = dispatcher.calls[2]
        history_summaries = [item["summary"] for item in second_implement_payload["task_context"]["history"]]
        self.assertIn("Fix SQL injection risk in search endpoint before approval.", history_summaries)

    def test_review_blocking_findings_force_error_transition_even_if_agent_reports_completed(self):
        dispatcher = SequenceDispatcher(
            {
                "implement": [
                    {
                        "status": "completed",
                        "summary": "Implemented the feature in the shared workspace.",
                    },
                    {
                        "status": "completed",
                        "summary": "Addressed the review findings in the workspace.",
                    },
                ],
                "review": [
                    {
                        "status": "completed",
                        "summary": "Review found blocking issues that require another implementation pass.",
                        "blocking_findings": [
                            {
                                "title": "Missing validation",
                                "severity": "blocking",
                            }
                        ],
                    },
                    {
                        "status": "completed",
                        "summary": "Reviewed the workspace and found no remaining issues.",
                        "blocking_findings": [],
                    },
                ],
            }
        )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "end")
        history = result["runtime_state"]["history"]
        self.assertEqual(history[1]["to_status"], "error")
        self.assertEqual(history[2]["task_id"], "implement")
        review_run = result["runtime_state"]["run_log"][1]
        self.assertEqual(review_run["raw_result"]["status"], "completed")
        self.assertEqual(review_run["validated_result"]["status"], "error")

    def test_needs_more_info_with_wait_transition_pauses_execution(self):
        dispatcher = SequenceDispatcher(
            {
                "implement": [
                    {
                        "status": "needs_more_info",
                        "summary": "Implementation blocked because required config values are missing.",
                    }
                ]
            }
        )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "wait")
        self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
        self.assertEqual(result["runtime_state"]["history"][-1]["to_status"], "needs_more_info")

    def test_invalid_structured_result_stops_execution_as_needs_more_info_with_synthetic_failure(self):
        dispatcher = SequenceDispatcher(
            {
                "implement": [
                    {
                        "status": "completed",
                    }
                ]
            }
        )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "invalid_result")
        self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
        self.assertEqual(len(result["runtime_state"]["history"]), 1)
        self.assertEqual(result["runtime_state"]["history"][-1]["task_id"], "implement")
        self.assertEqual(result["runtime_state"]["history"][-1]["to_status"], "needs_more_info")
        self.assertIsNone(result["runtime_state"]["active_run"])
        self.assertEqual(result["runtime_state"]["current_task_id"], "implement")
        self.assertEqual(
            result["runtime_state"]["pending_user_action"]["kind"],
            "execution_failure",
        )
        failed_run = result["runtime_state"]["run_log"][-1]
        self.assertEqual(failed_run["status"], "failed")
        self.assertEqual(failed_run["failure_kind"], "agent_invalid_result")
        self.assertEqual(failed_run["synthetic_result"]["status"], "needs_more_info")
        self.assertTrue(failed_run["synthetic_result"]["system_generated"])

    def test_missing_transition_stops_execution(self):
        graph = self.make_graph()
        graph["tasks"][0]["response_contract"] = {
            "allowed_statuses": ["completed", "needs_more_info"]
        }
        graph["tasks"][0]["transitions"].pop("completed")
        dispatcher = SequenceDispatcher(
            {
                "implement": [
                    {
                        "status": "completed",
                        "summary": "Implemented the feature in the shared workspace.",
                    }
                ]
            }
        )

        result = run_execution_pass(
            project_graph=graph,
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "missing_transition")
        self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
        self.assertEqual(result["runtime_state"]["pending_user_action"]["kind"], "execution_failure")
        failed_run = result["runtime_state"]["run_log"][-1]
        self.assertEqual(failed_run["failure_kind"], "missing_transition")
        self.assertEqual(failed_run["synthetic_result"]["status"], "needs_more_info")

    def test_orphaned_active_run_is_converted_to_failure_before_dispatch(self):
        runtime_state = self.make_runtime_state()
        runtime_state["current_task_id"] = "implement"
        runtime_state["project_status"] = "in_progress"
        runtime_state["run_log"] = [
            {
                "run_id": "run_001",
                "task_id": "implement",
                "assigned_agent_id": 2,
                "attempt": 1,
                "status": "running",
                "failure_kind": None,
                "task_execution_payload": {"task": {"id": "implement"}},
                "raw_stdout": None,
                "raw_stderr": None,
                "validated_result": None,
                "synthetic_result": None,
                "transition_target": None,
            }
        ]
        runtime_state["active_run"] = {
            "run_id": "run_001",
            "task_id": "implement",
            "assigned_agent_id": 2,
            "attempt": 1,
        }

        dispatcher = RecordingDispatcher(
            {
                "implement": [
                    {
                        "status": "completed",
                        "summary": "Implemented the feature in the shared workspace.",
                    }
                ]
            }
        )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=runtime_state,
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "interrupted_active_run")
        self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
        self.assertEqual(result["runtime_state"]["current_task_id"], "implement")
        self.assertIsNone(result["runtime_state"]["active_run"])
        self.assertEqual(dispatcher.calls, [])
        failed_run = result["runtime_state"]["run_log"][-1]
        self.assertEqual(failed_run["status"], "failed")
        self.assertEqual(failed_run["failure_kind"], "runner_terminated")
        self.assertTrue(failed_run["synthetic_result"]["system_generated"])
        self.assertEqual(result["runtime_state"]["history"][-1]["task_id"], "implement")
        self.assertEqual(result["runtime_state"]["history"][-1]["to_status"], "needs_more_info")
        self.assertEqual(result["runtime_state"]["history"][-1]["run_id"], "run_001")

    def test_dispatcher_timeout_stops_execution_as_needs_more_info_with_history_handoff(self):
        def timeout_dispatcher(_payload):
            raise DispatcherFailure(
                "Hermes dispatcher timed out after 90 seconds.",
                failure_kind="runner_timeout",
                raw_stdout="partial stdout",
                raw_stderr="partial stderr",
            )

        result = run_execution_pass(
            project_graph=self.make_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=timeout_dispatcher,
        )

        self.assertEqual(result["stop_reason"], "runner_timeout")
        self.assertEqual(result["runtime_state"]["project_status"], "needs_more_info")
        self.assertEqual(result["runtime_state"]["current_task_id"], "implement")
        self.assertIsNone(result["runtime_state"]["active_run"])
        self.assertEqual(result["runtime_state"]["pending_user_action"]["kind"], "execution_failure")
        failed_run = result["runtime_state"]["run_log"][-1]
        self.assertEqual(failed_run["failure_kind"], "runner_timeout")
        self.assertEqual(failed_run["raw_stdout"], "partial stdout")
        self.assertEqual(failed_run["raw_stderr"], "partial stderr")
        self.assertEqual(failed_run["synthetic_result"]["status"], "needs_more_info")
        self.assertEqual(result["runtime_state"]["history"][-1]["task_id"], "implement")
        self.assertEqual(result["runtime_state"]["history"][-1]["to_status"], "needs_more_info")
        self.assertEqual(
            result["runtime_state"]["history"][-1]["summary"],
            failed_run["synthetic_result"]["summary"],
        )

    def test_select_task_context_returns_structured_recent_history_and_handoff(self):
        history = [
            {
                "task_id": "design",
                "from_status": None,
                "to_status": "completed",
                "summary": "Drafted the design.",
                "actor": "1",
                "run_id": None,
            },
            {
                "task_id": "implement",
                "from_status": None,
                "to_status": "completed",
                "summary": "Built the initial implementation.",
                "actor": "2",
                "run_id": None,
            },
            {
                "task_id": "review",
                "from_status": None,
                "to_status": "error",
                "summary": "Add authorization checks before approval.",
                "actor": "3",
                "run_id": None,
            },
            {
                "task_id": "revise",
                "from_status": None,
                "to_status": "completed",
                "summary": "Applied the requested authorization fix.",
                "actor": "2",
                "run_id": None,
            },
            {
                "task_id": "review",
                "from_status": "error",
                "to_status": "completed",
                "summary": "Reviewed the fix and found no remaining issues.",
                "actor": "3",
                "run_id": None,
            },
        ]

        task_context = select_task_context(history, "review")

        self.assertEqual(
            [item["summary"] for item in task_context["recent_history"]],
            [
                "Built the initial implementation.",
                "Add authorization checks before approval.",
                "Applied the requested authorization fix.",
                "Reviewed the fix and found no remaining issues.",
            ],
        )
        self.assertEqual(
            task_context["same_task_prior_attempt"]["summary"],
            "Add authorization checks before approval.",
        )
        self.assertEqual(
            task_context["triggering_handoff"]["summary"],
            "Reviewed the fix and found no remaining issues.",
        )
        self.assertEqual(task_context["history"], task_context["recent_history"])

    def test_render_task_execution_prompt_includes_workspace_and_task_context(self):
        graph = self.make_graph()
        runtime_state = self.make_runtime_state()
        runtime_state["history"] = [
            {
                "task_id": "review",
                "from_status": "completed",
                "to_status": "error",
                "summary": "Fix SQL injection risk in search endpoint before approval.",
                "actor": "3",
                "run_id": None,
            }
        ]

        dispatcher = RecordingDispatcher(
            {
                "implement": [
                    {"status": "completed", "summary": "Implemented the feature in the shared workspace."}
                ],
                "review": [
                    {"status": "completed", "summary": "Reviewed the workspace and found no remaining issues."}
                ],
            }
        )

        run_execution_pass(
            project_graph=graph,
            registry=self.make_registry(),
            runtime_state=runtime_state,
            dispatcher=dispatcher,
            max_steps=1,
        )

        payload = dispatcher.calls[0]
        prompt = render_task_execution_prompt(payload)
        self.assertIn(WORKSPACE_PATH, prompt)
        self.assertIn("Task context:", prompt)
        self.assertIn("Recent history:", prompt)
        self.assertIn("Same-task prior attempt:", prompt)
        self.assertIn("Triggering handoff:", prompt)
        self.assertIn("Use triggering handoff as the primary reason this task is being run now.", prompt)
        self.assertIn("Summary requirements:", prompt)
        self.assertIn("write 1-2 short sentences", prompt)
        self.assertIn("do not use meta phrases like 'status is correct now', 'most important handoff fact', or 'next actor'", prompt)
        self.assertIn("Fix SQL injection risk in search endpoint before approval.", prompt)
        self.assertIn('"required_fields": [', prompt)

    @patch("execution_pass.subprocess.run")
    def test_hermes_dispatcher_builds_expected_command_and_parses_json(self, mock_run):
        mock_run.return_value = subprocess.CompletedProcess(
            args=["hermes"],
            returncode=0,
            stdout='{"status": "completed", "summary": "Implemented feature."}\n',
            stderr="",
        )

        payload = {
            "project": {"title": "Execution Smoke", "description": "desc"},
            "task": {"id": "implement", "title": "Implement feature", "description": "Do it."},
            "assignment": {"assigned_agent_id": 2, "reason": "matched"},
            "agent": {
                "id": 2,
                "name": "python-engineer",
                "role": "engineer",
                "instructions": "Implement Python tasks.",
                "constraints": ["Follow project conventions"],
                "toolsets": ["file", "terminal"],
                "skills": ["implementation", "tests"],
                "max_iterations": 12,
                "model_provider": None,
                "model_name": None,
            },
            "workspace_path": WORKSPACE_PATH,
            "task_context": {
                "recent_history": [],
                "same_task_prior_attempt": None,
                "triggering_handoff": None,
                "history": [],
            },
            "response_contract": {
                "required_fields": ["status", "summary"],
                "allowed_statuses": ["completed", "error"],
            },
        }

        result = dispatch_with_hermes(payload, hermes_command="hermes")

        self.assertEqual(result["raw_result"], {"status": "completed", "summary": "Implemented feature."})
        self.assertEqual(result["raw_stdout"], '{"status": "completed", "summary": "Implemented feature."}\n')
        self.assertEqual(result["raw_stderr"], "")
        self.assertEqual(result["exit_code"], 0)
        self.assertIsNone(result["signal"])
        command = mock_run.call_args.kwargs["args"] if "args" in mock_run.call_args.kwargs else mock_run.call_args.args[0]
        self.assertEqual(command[:4], ["hermes", "chat", "-Q", "--source"])
        self.assertIn("tool", command)
        self.assertIn("--max-turns", command)
        self.assertIn("12", command)
        self.assertIn("-t", command)
        self.assertIn("file,terminal", command)
        self.assertIn("-s", command)
        self.assertIn("implementation,tests", command)
        self.assertEqual(mock_run.call_args.kwargs["cwd"], WORKSPACE_PATH)

    @patch("execution_pass.subprocess.run")
    def test_hermes_dispatcher_raises_on_nonzero_exit(self, mock_run):
        mock_run.return_value = subprocess.CompletedProcess(
            args=["hermes"],
            returncode=1,
            stdout="",
            stderr="boom",
        )

        payload = {
            "project": {"title": "Execution Smoke", "description": "desc"},
            "task": {"id": "implement", "title": "Implement feature", "description": "Do it."},
            "assignment": {"assigned_agent_id": 2, "reason": "matched"},
            "agent": {
                "id": 2,
                "name": "python-engineer",
                "role": "engineer",
                "instructions": "Implement Python tasks.",
                "constraints": [],
                "toolsets": [],
                "skills": [],
                "max_iterations": None,
                "model_provider": None,
                "model_name": None,
            },
            "workspace_path": WORKSPACE_PATH,
            "task_context": {
                "recent_history": [],
                "same_task_prior_attempt": None,
                "triggering_handoff": None,
                "history": [],
            },
            "response_contract": {
                "required_fields": ["status", "summary"],
                "allowed_statuses": ["completed", "error"],
            },
        }

        with self.assertRaisesRegex(Exception, "Hermes dispatcher exited with code 1"):
            dispatch_with_hermes(payload, hermes_command="hermes")

    @patch("execution_pass.subprocess.run")
    def test_hermes_dispatcher_raises_runner_timeout_on_subprocess_timeout(self, mock_run):
        mock_run.side_effect = subprocess.TimeoutExpired(
            cmd=["hermes", "chat"],
            timeout=123,
            output="partial stdout",
            stderr="partial stderr",
        )

        payload = {
            "project": {"title": "Execution Smoke", "description": "desc"},
            "task": {"id": "implement", "title": "Implement feature", "description": "Do it."},
            "assignment": {"assigned_agent_id": 2, "reason": "matched"},
            "agent": {
                "id": 2,
                "name": "python-engineer",
                "role": "engineer",
                "instructions": "Implement Python tasks.",
                "constraints": [],
                "toolsets": [],
                "skills": [],
                "max_iterations": None,
                "model_provider": None,
                "model_name": None,
                "dispatch_timeout_seconds": 123,
            },
            "workspace_path": WORKSPACE_PATH,
            "task_context": {
                "recent_history": [],
                "same_task_prior_attempt": None,
                "triggering_handoff": None,
                "history": [],
            },
            "response_contract": {
                "required_fields": ["status", "summary"],
                "allowed_statuses": ["completed", "error"],
            },
        }

        with self.assertRaises(DispatcherFailure) as exc_info:
            dispatch_with_hermes(payload, hermes_command="hermes")

        exc = exc_info.exception
        self.assertEqual(exc.failure_kind, "runner_timeout")
        self.assertEqual(exc.raw_stdout, "partial stdout")
        self.assertEqual(exc.raw_stderr, "partial stderr")
        self.assertIn("timed out after 123", str(exc))
        self.assertEqual(mock_run.call_args.kwargs["timeout"], 123)

    def test_realistic_multistep_graph_reaches_end_and_propagates_feedback(self):
        dispatcher = RecordingDispatcher(
            {
                "design": [
                    {
                        "status": "completed",
                        "summary": "Wrote the initial design in the shared workspace.",
                    }
                ],
                "implement": [
                    {
                        "status": "completed",
                        "summary": "Implemented the first pass from the design.",
                    }
                ],
                "review": [
                    {
                        "status": "error",
                        "summary": "The pagination path still misses authorization checks.",
                    },
                    {
                        "status": "completed",
                        "summary": "Reviewed the revision and found no remaining issues.",
                    },
                ],
                "revise": [
                    {
                        "status": "completed",
                        "summary": "Added the missing authorization checks and updated tests.",
                    }
                ],
            }
        )

        result = run_execution_pass(
            project_graph=self.make_realistic_multistep_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
        )

        self.assertEqual(result["stop_reason"], "end")
        self.assertEqual(result["runtime_state"]["project_status"], "completed")
        self.assertEqual(
            [entry["task_id"] for entry in result["runtime_state"]["history"]],
            ["design", "implement", "review", "revise", "review"],
        )

        revise_payload = dispatcher.calls[3]
        revise_task_context = revise_payload["task_context"]
        revise_summaries = [item["summary"] for item in revise_task_context["recent_history"]]
        self.assertIn("Implemented the first pass from the design.", revise_summaries)
        self.assertEqual(
            revise_task_context["triggering_handoff"]["summary"],
            "The pagination path still misses authorization checks.",
        )
        self.assertIsNone(revise_task_context["same_task_prior_attempt"])

        second_review_payload = dispatcher.calls[4]
        second_review_task_context = second_review_payload["task_context"]
        second_review_summaries = [item["summary"] for item in second_review_task_context["recent_history"]]
        self.assertIn("The pagination path still misses authorization checks.", second_review_summaries)
        self.assertIn("Added the missing authorization checks and updated tests.", second_review_summaries)
        self.assertEqual(
            second_review_task_context["same_task_prior_attempt"]["summary"],
            "The pagination path still misses authorization checks.",
        )
        self.assertEqual(
            second_review_task_context["triggering_handoff"]["summary"],
            "Added the missing authorization checks and updated tests.",
        )

    def test_execution_pass_matches_expected_output_fixture(self):
        fixture_dir = FIXTURES_ROOT / "execution-multistep-alpha"
        registry = load_json(fixture_dir / "registry.fixture.json")
        project_graph = load_json(fixture_dir / "project-graph.fixture.json")
        runtime_state = load_json(fixture_dir / "runtime-state.fixture.json")
        responses = load_json(fixture_dir / "responses.fixture.json")
        expected = load_json(fixture_dir / "expected-output.fixture.json")

        result = run_execution_pass(
            project_graph=project_graph,
            registry=registry,
            runtime_state=runtime_state,
            dispatcher=SequenceDispatcher(responses),
        )

        self.assertEqual(result, expected)

    def test_fixture_cli_smoke_writes_expected_output(self):
        fixture_dir = FIXTURES_ROOT / "execution-multistep-alpha"
        with tempfile.TemporaryDirectory() as temp_dir:
            output_path = Path(temp_dir) / "actual-output.json"
            runtime_state_copy = Path(temp_dir) / "runtime-state.json"
            runtime_state_copy.write_text((fixture_dir / "runtime-state.fixture.json").read_text())
            completed = subprocess.run(
                [
                    "python3",
                    "execution_pass.py",
                    str(fixture_dir / "registry.fixture.json"),
                    str(fixture_dir / "project-graph.fixture.json"),
                    str(runtime_state_copy),
                    str(fixture_dir / "responses.fixture.json"),
                    "--dispatcher",
                    "fixture",
                    "--output",
                    str(output_path),
                ],
                cwd=PROJECT_ROOT,
                capture_output=True,
                text=True,
                check=False,
            )

            self.assertEqual(completed.returncode, 0, msg=completed.stderr or completed.stdout)
            actual = load_json(output_path)

        expected = load_json(fixture_dir / "expected-output.fixture.json")
        self.assertEqual(actual, expected)

    def test_max_steps_exceeded_fails_tight_loop_deterministically(self):
        dispatcher = SequenceDispatcher(
            {
                "design": [
                    {"status": "completed", "summary": "Wrote the design."}
                ],
                "implement": [
                    {"status": "completed", "summary": "Implemented the requested change."}
                ],
                "review": [
                    {"status": "error", "summary": "Request another revision because defects remain."},
                    {"status": "error", "summary": "Request another revision again because defects remain."},
                ],
                "revise": [
                    {"status": "completed", "summary": "Applied the requested revision."}
                ],
            }
        )

        result = run_execution_pass(
            project_graph=self.make_realistic_multistep_graph(),
            registry=self.make_registry(),
            runtime_state=self.make_runtime_state(),
            dispatcher=dispatcher,
            max_steps=4,
        )

        self.assertEqual(result["stop_reason"], "max_steps_exceeded")
        self.assertEqual(result["runtime_state"]["project_status"], "error")
        self.assertEqual(result["final_task_id"], "review")
        self.assertEqual(
            [entry["task_id"] for entry in result["runtime_state"]["history"]],
            ["design", "implement", "review", "revise"],
        )

    def test_real_hermes_dispatcher_smoke_returns_valid_json(self):
        with tempfile.TemporaryDirectory() as workspace_path:
            payload = {
                "project": {
                    "title": "Execution Smoke",
                    "description": "Verify the real Hermes dispatcher returns structured JSON.",
                },
                "task": {
                    "id": "smoke",
                    "title": "Return a structured smoke result",
                    "description": "Return completed with a brief confirmation summary.",
                },
                "assignment": {"assigned_agent_id": 999, "reason": "dispatcher smoke"},
                "agent": {
                    "id": 999,
                    "name": "smoke-runner",
                    "role": "reviewer",
                    "instructions": "Return only the required JSON object.",
                    "constraints": ["Do not emit any prose outside the JSON object."],
                    "toolsets": ["file"],
                    "skills": [],
                    "max_iterations": 4,
                    "model_provider": None,
                    "model_name": None,
                },
                "workspace_path": workspace_path,
                "task_context": {
                    "recent_history": [],
                    "same_task_prior_attempt": None,
                    "triggering_handoff": None,
                    "history": [],
                },
                "response_contract": {
                    "required_fields": ["status", "summary"],
                    "allowed_statuses": [
                        "completed",
                        "error",
                        "needs_more_info",
                        "on_hold",
                        "review",
                    ],
                },
            }

            result = dispatch_with_hermes(payload, hermes_command="hermes")

        self.assertEqual(result["raw_result"]["status"], "completed")
        self.assertIsInstance(result["raw_result"]["summary"], str)
        self.assertTrue(result["raw_result"]["summary"].strip())


if __name__ == "__main__":
    unittest.main()
