import argparse
import copy
import json
import subprocess
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional


ALLOWED_STATUSES = {
    "ready",
    "in_progress",
    "needs_more_info",
    "review",
    "on_hold",
    "error",
    "cancelled",
    "completed",
}


class ExecutionPassError(Exception):
    pass


class DispatcherFailure(ExecutionPassError):
    def __init__(
        self,
        message: str,
        *,
        failure_kind: str,
        raw_stdout: Optional[str] = None,
        raw_stderr: Optional[str] = None,
        exit_code: Optional[int] = None,
        signal: Optional[int] = None,
    ):
        super().__init__(message)
        self.failure_kind = failure_kind
        self.raw_stdout = raw_stdout
        self.raw_stderr = raw_stderr
        self.exit_code = exit_code
        self.signal = signal


PersistRuntimeState = Optional[Callable[[Dict[str, Any]], None]]

# A memory gate receives a context dict and returns a decision dict. A
# returned "status" overrides the task's reported status before its
# transition fires; status=None (or no key) means "pass through unchanged".
# See orchestrator/memory_gate.py for the reference adapter and docs/GATE.md
# in okf-memory for the contract.
MemoryGate = Optional[Callable[[Dict[str, Any]], Dict[str, Any]]]

# A memory producer receives the same context and synthesizes the task's OKF
# concept(s) into the run's bundle. It runs before the gate so the gate sees
# the just-produced output. Returns nothing. See orchestrator/memory_producer.py.
MemoryProducer = Optional[Callable[[Dict[str, Any]], None]]


def load_json(path: str) -> Any:
    return json.loads(Path(path).read_text())


def build_registry_index(registry: List[Dict[str, Any]]) -> Dict[Any, Dict[str, Any]]:
    return {agent.get("id"): agent for agent in registry}


def build_task_index(project_graph: Dict[str, Any]) -> Dict[str, Dict[str, Any]]:
    return {task["id"]: task for task in project_graph.get("tasks", [])}


def validate_entry_task(project_graph: Dict[str, Any], task_index: Dict[str, Dict[str, Any]]) -> str:
    entry_task_id = project_graph.get("entry_task_id")
    if not entry_task_id:
        raise ExecutionPassError("Approved assigned graph is missing required field 'entry_task_id'.")
    if entry_task_id not in task_index:
        raise ExecutionPassError("entry_task_id does not refer to an existing task.")
    return entry_task_id


def validate_assignment(task: Dict[str, Any], registry_index: Dict[Any, Dict[str, Any]]) -> Dict[str, Any]:
    resolution = task.get("assignment_resolution")
    if not isinstance(resolution, dict):
        raise ExecutionPassError(f"Task {task.get('id')} is missing assignment_resolution.")
    if resolution.get("status") != "assigned":
        raise ExecutionPassError(f"Task {task.get('id')} is not executable because assignment status is not 'assigned'.")

    assigned_agent_id = resolution.get("assigned_agent_id")
    if assigned_agent_id is None:
        raise ExecutionPassError(f"Task {task.get('id')} is missing assigned_agent_id.")

    agent = registry_index.get(assigned_agent_id)
    if not agent:
        raise ExecutionPassError(f"Task {task.get('id')} references unknown agent id {assigned_agent_id}.")
    if not agent.get("enabled", False):
        raise ExecutionPassError(f"Task {task.get('id')} references disabled agent id {assigned_agent_id}.")
    return agent


def latest_task_status(history: List[Dict[str, Any]], task_id: str) -> Optional[str]:
    for item in reversed(history):
        if item.get("task_id") == task_id:
            return item.get("to_status") or item.get("status")
    return None


def select_task_context(history: List[Dict[str, Any]], current_task_id: str, limit: int = 4) -> Dict[str, Any]:
    recent_history = history[-limit:] if history else []

    same_task_prior_attempt = None
    for item in reversed(history[:-1]):
        if item.get("task_id") == current_task_id:
            same_task_prior_attempt = item
            break

    triggering_handoff = history[-1] if history else None

    return {
        "recent_history": recent_history,
        "same_task_prior_attempt": same_task_prior_attempt,
        "triggering_handoff": triggering_handoff,
        "history": recent_history,
    }


def derive_allowed_statuses(task: Dict[str, Any]) -> List[str]:
    response_contract = task.get("response_contract") or {}
    explicit_allowed = response_contract.get("allowed_statuses")
    if explicit_allowed is None:
        explicit_allowed = task.get("allowed_statuses")

    candidate_statuses = explicit_allowed
    if candidate_statuses is None:
        candidate_statuses = list((task.get("transitions") or {}).keys())

    if not isinstance(candidate_statuses, list) or not candidate_statuses:
        raise ExecutionPassError(f"Task {task.get('id')} must declare or derive at least one allowed status.")

    invalid = sorted({status for status in candidate_statuses if status not in ALLOWED_STATUSES})
    if invalid:
        raise ExecutionPassError(
            f"Task {task.get('id')} has unsupported allowed statuses: {', '.join(invalid)}."
        )

    return sorted(dict.fromkeys(candidate_statuses))


def derive_response_contract(task: Dict[str, Any]) -> Dict[str, Any]:
    response_contract = copy.deepcopy(task.get("response_contract") or {})
    response_contract["required_fields"] = ["status", "summary"]
    response_contract["allowed_statuses"] = derive_allowed_statuses(task)
    return response_contract


def build_task_execution_payload(
    project_graph: Dict[str, Any],
    task: Dict[str, Any],
    agent: Dict[str, Any],
    runtime_state: Dict[str, Any],
) -> Dict[str, Any]:
    resolution = task["assignment_resolution"]
    response_contract = derive_response_contract(task)
    return {
        "project": {
            "title": project_graph.get("project", {}).get("title", ""),
            "description": project_graph.get("project", {}).get("description", ""),
        },
        "task": {
            "id": task.get("id"),
            "title": task.get("title", ""),
            "description": task.get("description", ""),
        },
        "assignment": {
            "assigned_agent_id": resolution.get("assigned_agent_id"),
            "reason": resolution.get("reason", ""),
        },
        "agent": {
            "id": agent.get("id"),
            "name": agent.get("name", ""),
            "role": agent.get("role", ""),
            "instructions": agent.get("instructions", ""),
            "constraints": agent.get("constraints", []),
            "toolsets": agent.get("toolsets", []),
            "skills": agent.get("skills", []),
            "max_iterations": agent.get("max_iterations"),
            "execution_strategy": agent.get("execution_strategy"),
            "runtime_config_path": agent.get("runtime_config_path"),
            "description": agent.get("description", ""),
            "model_provider": agent.get("model_provider"),
            "model_name": agent.get("model_name"),
        },
        "workspace_path": runtime_state["workspace_path"],
        "task_context": select_task_context(runtime_state.get("history", []), task.get("id", "")),
        "response_contract": response_contract,
    }


def render_task_execution_prompt(payload: Dict[str, Any]) -> str:
    agent = payload["agent"]
    project = payload["project"]
    task = payload["task"]
    task_context = payload.get("task_context", {})
    recent_history = task_context.get("recent_history") or task_context.get("history") or []
    same_task_prior_attempt = task_context.get("same_task_prior_attempt")
    triggering_handoff = task_context.get("triggering_handoff")

    constraints = agent.get("constraints", []) or []
    toolsets = agent.get("toolsets", []) or []
    skills = agent.get("skills", []) or []

    constraint_block = "\n".join(f"- {item}" for item in constraints) if constraints else "- None"
    toolset_block = ", ".join(toolsets) if toolsets else "None"
    skill_block = ", ".join(skills) if skills else "None"

    def format_history_item(item: Dict[str, Any]) -> str:
        return f"- task={item.get('task_id')} status={item.get('to_status') or item.get('status')}: {item.get('summary')}"

    recent_history_block = "\n".join(format_history_item(item) for item in recent_history) if recent_history else "- None"
    same_task_prior_attempt_block = (
        format_history_item(same_task_prior_attempt) if same_task_prior_attempt else "- None"
    )
    triggering_handoff_block = format_history_item(triggering_handoff) if triggering_handoff else "- None"

    response_contract = json.dumps(payload.get("response_contract", {}), indent=2)

    return (
        f"You are the {agent.get('name', 'assigned-agent')} agent.\n\n"
        f"Role:\n{agent.get('role', '')}\n\n"
        f"Base instructions:\n{agent.get('instructions', '')}\n\n"
        f"Constraints:\n{constraint_block}\n\n"
        f"Toolsets enabled for this task:\n{toolset_block}\n\n"
        f"Preloaded skills for this task:\n{skill_block}\n\n"
        f"Project:\n- {project.get('title', '')}\n- {project.get('description', '')}\n\n"
        f"Current task:\n- id: {task.get('id', '')}\n- title: {task.get('title', '')}\n- description: {task.get('description', '')}\n\n"
        f"Workspace path:\n{payload.get('workspace_path', '')}\n\n"
        f"Task context:\n"
        f"Recent history:\n{recent_history_block}\n\n"
        f"Same-task prior attempt:\n{same_task_prior_attempt_block}\n\n"
        f"Triggering handoff:\n{triggering_handoff_block}\n\n"
        "Use triggering handoff as the primary reason this task is being run now. "
        "Use same-task prior attempt to avoid repeating the previous attempt's mistakes. "
        "Use recent history as nearby execution context, not as the primary instruction source.\n\n"
        "Operate directly against the shared workspace for this project. Read and modify files there as needed. "
        "If workspace state and handoff context conflict, prefer the workspace as current material state and explain the conflict in summary. "
        "Do not invent workflow state. Return only the structured JSON result requested below.\n\n"
        "Summary requirements:\n"
        "- write 1-2 short sentences, not a long paragraph\n"
        "- first sentence: concrete reason the returned status is correct from the current workspace/task state\n"
        "- optional second sentence: only the most important handoff fact or next action\n"
        "- stay concise and specific; avoid restating the full task description\n"
        "- do not use meta phrases like 'status is correct now', 'most important handoff fact', or 'next actor'\n\n"
        f"Response contract:\n{response_contract}\n"
    )


def extract_first_json_object(text: str) -> Dict[str, Any]:
    fallback_object: Optional[Dict[str, Any]] = None
    start = text.find("{")
    while start != -1:
        depth = 0
        in_string = False
        escape = False
        for index in range(start, len(text)):
            char = text[index]
            if in_string:
                if escape:
                    escape = False
                elif char == "\\":
                    escape = True
                elif char == '"':
                    in_string = False
                continue
            if char == '"':
                in_string = True
            elif char == "{":
                depth += 1
            elif char == "}":
                depth -= 1
                if depth == 0:
                    candidate = text[start : index + 1]
                    try:
                        parsed = json.loads(candidate)
                    except json.JSONDecodeError:
                        break
                    if isinstance(parsed, dict):
                        if {"status", "summary"}.issubset(parsed.keys()):
                            return parsed
                        if fallback_object is None:
                            fallback_object = parsed
                    break
        start = text.find("{", start + 1)
    if fallback_object is not None:
        return fallback_object
    raise ExecutionPassError("No JSON object found in Hermes output.")


def derive_dispatch_timeout_seconds(agent: Dict[str, Any]) -> Optional[int]:
    timeout_value = agent.get("dispatch_timeout_seconds")
    if timeout_value is None:
        timeout_value = agent.get("execution_timeout_seconds")
    if timeout_value is None:
        return None
    if not isinstance(timeout_value, int) or timeout_value <= 0:
        raise ExecutionPassError("Agent dispatch timeout must be a positive integer number of seconds.")
    return timeout_value


def dispatch_with_hermes(payload: Dict[str, Any], *, hermes_command: str = "hermes") -> Dict[str, Any]:
    prompt = render_task_execution_prompt(payload)
    agent = payload.get("agent", {})
    dispatch_timeout_seconds = derive_dispatch_timeout_seconds(agent)

    command = [
        hermes_command,
        "chat",
        "-Q",
        "--source",
        "tool",
    ]

    max_iterations = agent.get("max_iterations")
    if max_iterations:
        command.extend(["--max-turns", str(max_iterations)])

    toolsets = agent.get("toolsets") or []
    if toolsets:
        command.extend(["-t", ",".join(toolsets)])

    skills = agent.get("skills") or []
    if skills:
        command.extend(["-s", ",".join(skills)])

    model_provider = agent.get("model_provider")
    if model_provider:
        command.extend(["--provider", str(model_provider)])

    model_name = agent.get("model_name")
    if model_name:
        command.extend(["-m", str(model_name)])

    command.extend(["-q", prompt])

    try:
        completed = subprocess.run(
            command,
            cwd=payload.get("workspace_path") or None,
            capture_output=True,
            text=True,
            check=False,
            timeout=dispatch_timeout_seconds,
        )
    except subprocess.TimeoutExpired as exc:
        raw_stdout = exc.output if isinstance(exc.output, str) else None
        raw_stderr = exc.stderr if isinstance(exc.stderr, str) else None
        raise DispatcherFailure(
            f"Hermes dispatcher timed out after {int(exc.timeout)} seconds.",
            failure_kind="runner_timeout",
            raw_stdout=raw_stdout,
            raw_stderr=raw_stderr,
        ) from exc

    signal = -completed.returncode if completed.returncode < 0 else None
    if completed.returncode != 0:
        failure_kind = "runner_terminated" if signal is not None else "dispatcher_error"
        raise DispatcherFailure(
            f"Hermes dispatcher exited with code {completed.returncode}: {completed.stderr.strip() or completed.stdout.strip()}",
            failure_kind=failure_kind,
            raw_stdout=completed.stdout,
            raw_stderr=completed.stderr,
            exit_code=completed.returncode,
            signal=signal,
        )

    try:
        raw_result = extract_first_json_object(completed.stdout)
    except ExecutionPassError as exc:
        raise DispatcherFailure(
            str(exc),
            failure_kind="parse_error",
            raw_stdout=completed.stdout,
            raw_stderr=completed.stderr,
            exit_code=completed.returncode,
            signal=signal,
        ) from exc

    return {
        "raw_result": raw_result,
        "raw_stdout": completed.stdout,
        "raw_stderr": completed.stderr,
        "exit_code": completed.returncode,
        "signal": signal,
    }


def validate_semantic_rules(result: Dict[str, Any], response_contract: Dict[str, Any]) -> Dict[str, str]:
    normalized = {"status": result["status"], "summary": result["summary"].strip()}
    semantic_rules = response_contract.get("semantic_rules") or []
    if not semantic_rules:
        return normalized
    if not isinstance(semantic_rules, list):
        raise ExecutionPassError("Response contract field 'semantic_rules' must be a list when provided.")

    for rule in semantic_rules:
        if not isinstance(rule, dict):
            raise ExecutionPassError("Each semantic rule must be an object.")

        field = rule.get("field")
        condition = rule.get("condition")
        force_status = rule.get("force_status")
        if not field or not isinstance(field, str):
            raise ExecutionPassError("Semantic rule is missing required string field 'field'.")
        if condition not in {"non_empty_list"}:
            raise ExecutionPassError(f"Semantic rule for field '{field}' uses unsupported condition '{condition}'.")
        if force_status not in ALLOWED_STATUSES:
            raise ExecutionPassError(
                f"Semantic rule for field '{field}' uses unsupported force_status '{force_status}'."
            )

        value = result.get(field)
        if value is None:
            matches = False
        elif condition == "non_empty_list":
            if not isinstance(value, list):
                raise ExecutionPassError(
                    f"Task result field '{field}' must be a list when semantic rule condition is 'non_empty_list'."
                )
            matches = bool(value)
        else:
            matches = False

        if matches:
            normalized["status"] = force_status

    return normalized


def validate_task_result(result: Any, response_contract: Dict[str, Any]) -> Dict[str, str]:
    if not isinstance(result, dict):
        raise ExecutionPassError("Task result must be a JSON object.")

    allowed_statuses = response_contract.get("allowed_statuses") or []
    if not isinstance(allowed_statuses, list) or not allowed_statuses:
        raise ExecutionPassError("Response contract must declare a non-empty allowed_statuses list.")

    status = result.get("status")
    summary = result.get("summary")

    if status is None:
        raise ExecutionPassError("Task result is missing required field 'status'.")
    if summary is None:
        raise ExecutionPassError("Task result is missing required field 'summary'.")
    if not isinstance(status, str):
        raise ExecutionPassError("Task result field 'status' must be a string.")
    if status not in ALLOWED_STATUSES:
        raise ExecutionPassError(f"Task result returned unsupported status '{status}'.")
    if status not in allowed_statuses:
        allowed_display = ", ".join(allowed_statuses)
        raise ExecutionPassError(
            f"Task result returned status '{status}' outside the allowed subset: {allowed_display}."
        )
    if not isinstance(summary, str) or not summary.strip():
        raise ExecutionPassError("Task result field 'summary' must be a non-empty string.")

    normalized = validate_semantic_rules(result, response_contract)
    if normalized["status"] not in allowed_statuses:
        allowed_display = ", ".join(allowed_statuses)
        raise ExecutionPassError(
            f"Task result normalized to status '{normalized['status']}' outside the allowed subset: {allowed_display}."
        )

    return normalized


def initialize_runtime_state(project_graph: Dict[str, Any], runtime_state: Dict[str, Any]) -> Dict[str, Any]:
    state = copy.deepcopy(runtime_state)
    task_index = build_task_index(project_graph)
    entry_task_id = validate_entry_task(project_graph, task_index)

    if "workspace_path" not in state or not state["workspace_path"]:
        raise ExecutionPassError("Runtime state is missing required field 'workspace_path'.")

    state.setdefault("history", [])
    state.setdefault("run_log", [])
    state.setdefault("project_status", "pending")
    state.setdefault("current_task_id", entry_task_id)
    state.setdefault("active_run", None)
    state.setdefault("pending_user_action", None)

    if state["current_task_id"] not in task_index:
        raise ExecutionPassError("Runtime state current_task_id does not refer to an existing task.")

    return state


def next_run_id(state: Dict[str, Any]) -> str:
    return f"run_{len(state.get('run_log', [])) + 1:03d}"


def next_attempt_number(state: Dict[str, Any], task_id: str) -> int:
    prior_attempts = [entry for entry in state.get("run_log", []) if entry.get("task_id") == task_id]
    return len(prior_attempts) + 1


def persist_runtime_state(state: Dict[str, Any], callback: PersistRuntimeState) -> None:
    if callback is not None:
        callback(copy.deepcopy(state))


def synthesize_failure_result(task_id: str, failure_kind: str, error_message: str) -> Dict[str, Any]:
    return {
        "status": "needs_more_info",
        "summary": (
            f"Execution of {task_id} failed because {error_message}. "
            "Partial workspace artifacts may exist. User review is required."
        ),
        "failure_kind": failure_kind,
        "system_generated": True,
    }


def normalize_dispatch_result(dispatch_result: Dict[str, Any]) -> Dict[str, Any]:
    if isinstance(dispatch_result, dict) and "raw_result" in dispatch_result:
        return {
            "raw_result": dispatch_result.get("raw_result"),
            "raw_stdout": dispatch_result.get("raw_stdout"),
            "raw_stderr": dispatch_result.get("raw_stderr"),
            "exit_code": dispatch_result.get("exit_code"),
            "signal": dispatch_result.get("signal"),
        }
    return {
        "raw_result": dispatch_result,
        "raw_stdout": None,
        "raw_stderr": None,
        "exit_code": None,
        "signal": None,
    }


def append_synthetic_failure_history(state: Dict[str, Any], log_entry: Dict[str, Any], task_id: str) -> None:
    synthetic_result = log_entry.get("synthetic_result")
    if not isinstance(synthetic_result, dict):
        return

    latest_history = state.get("history", [])[-1] if state.get("history") else None
    if isinstance(latest_history, dict) and latest_history.get("run_id") == log_entry.get("run_id"):
        return

    prior_status = latest_task_status(state.get("history", []), task_id)
    state.setdefault("history", []).append(
        {
            "task_id": task_id,
            "from_status": prior_status,
            "to_status": synthetic_result["status"],
            "summary": synthetic_result["summary"],
            "actor": "system",
            "run_id": log_entry.get("run_id"),
        }
    )


def mark_running_attempt_failed(
    state: Dict[str, Any],
    *,
    log_entry: Dict[str, Any],
    task_id: str,
    failure_kind: str,
    error_message: str,
) -> None:
    log_entry["status"] = "failed"
    log_entry["failure_kind"] = failure_kind
    log_entry["validation"] = "invalid"
    log_entry["error"] = error_message
    log_entry["synthetic_result"] = synthesize_failure_result(task_id, failure_kind, error_message)
    append_synthetic_failure_history(state, log_entry, task_id)
    state["project_status"] = "needs_more_info"
    state["current_task_id"] = task_id
    state["active_run"] = None
    state["pending_user_action"] = {
        "kind": "execution_failure",
        "task_id": task_id,
        "run_id": log_entry.get("run_id"),
        "message": log_entry["synthetic_result"]["summary"],
    }


def recover_orphaned_active_run(state: Dict[str, Any]) -> bool:
    active_run = state.get("active_run")
    if not isinstance(active_run, dict):
        return False

    run_id = active_run.get("run_id")
    for log_entry in reversed(state.get("run_log", [])):
        if log_entry.get("run_id") == run_id:
            mark_running_attempt_failed(
                state,
                log_entry=log_entry,
                task_id=active_run.get("task_id") or state.get("current_task_id"),
                failure_kind="runner_terminated",
                error_message="the runner was interrupted before the task completed",
            )
            return True

    synthetic_log_entry = {
        "run_id": run_id or next_run_id(state),
        "task_id": active_run.get("task_id") or state.get("current_task_id"),
        "assigned_agent_id": active_run.get("assigned_agent_id"),
        "attempt": active_run.get("attempt", 1),
        "status": "running",
        "failure_kind": None,
        "task_execution_payload": {},
        "raw_stdout": None,
        "raw_stderr": None,
        "raw_result": None,
        "validation": None,
        "validated_result": None,
        "synthetic_result": None,
        "transition_target": None,
        "exit_code": None,
        "signal": None,
        "error": None,
    }
    state.setdefault("run_log", []).append(synthetic_log_entry)
    mark_running_attempt_failed(
        state,
        log_entry=synthetic_log_entry,
        task_id=synthetic_log_entry["task_id"],
        failure_kind="runner_terminated",
        error_message="the runner was interrupted before the task completed",
    )
    return True


def run_execution_pass(
    project_graph: Dict[str, Any],
    registry: List[Dict[str, Any]],
    runtime_state: Dict[str, Any],
    dispatcher: Callable[[Dict[str, Any]], Dict[str, Any]],
    *,
    max_steps: int = 100,
    persist_callback: PersistRuntimeState = None,
    memory_producer: MemoryProducer = None,
    memory_gate: MemoryGate = None,
) -> Dict[str, Any]:
    task_index = build_task_index(project_graph)
    registry_index = build_registry_index(registry)
    state = initialize_runtime_state(project_graph, runtime_state)

    if recover_orphaned_active_run(state):
        persist_runtime_state(state, persist_callback)
        return {
            "runtime_state": state,
            "stop_reason": "interrupted_active_run",
            "final_task_id": state.get("current_task_id"),
        }

    for _ in range(max_steps):
        current_task = task_index[state["current_task_id"]]
        agent = validate_assignment(current_task, registry_index)
        payload = build_task_execution_payload(project_graph, current_task, agent, state)
        response_contract = payload["response_contract"]
        allowed_statuses = response_contract["allowed_statuses"]
        state["project_status"] = "in_progress"
        state["pending_user_action"] = None

        log_entry: Dict[str, Any] = {
            "run_id": next_run_id(state),
            "task_id": current_task["id"],
            "assigned_agent_id": agent["id"],
            "attempt": next_attempt_number(state, current_task["id"]),
            "status": "running",
            "failure_kind": None,
            "task_execution_payload": payload,
            "raw_stdout": None,
            "raw_stderr": None,
            "raw_result": None,
            "validation": None,
            "validated_result": None,
            "synthetic_result": None,
            "transition_target": None,
            "exit_code": None,
            "signal": None,
            "error": None,
        }
        state["run_log"].append(log_entry)
        state["active_run"] = {
            "run_id": log_entry["run_id"],
            "task_id": log_entry["task_id"],
            "assigned_agent_id": log_entry["assigned_agent_id"],
            "attempt": log_entry["attempt"],
        }
        persist_runtime_state(state, persist_callback)

        try:
            dispatch_result = normalize_dispatch_result(dispatcher(payload))
            log_entry["raw_stdout"] = dispatch_result["raw_stdout"]
            log_entry["raw_stderr"] = dispatch_result["raw_stderr"]
            log_entry["exit_code"] = dispatch_result["exit_code"]
            log_entry["signal"] = dispatch_result["signal"]
            log_entry["raw_result"] = dispatch_result["raw_result"]
            persist_runtime_state(state, persist_callback)

            result = validate_task_result(dispatch_result["raw_result"], response_contract)
            log_entry["validation"] = "valid"
            log_entry["validated_result"] = result
        except DispatcherFailure as exc:
            log_entry["raw_stdout"] = exc.raw_stdout
            log_entry["raw_stderr"] = exc.raw_stderr
            log_entry["exit_code"] = exc.exit_code
            log_entry["signal"] = exc.signal
            mark_running_attempt_failed(
                state,
                log_entry=log_entry,
                task_id=current_task["id"],
                failure_kind=exc.failure_kind,
                error_message=str(exc),
            )
            persist_runtime_state(state, persist_callback)
            return {
                "runtime_state": state,
                "stop_reason": exc.failure_kind,
                "final_task_id": current_task["id"],
            }
        except Exception as exc:  # includes ExecutionPassError and dispatcher errors
            failure_kind = "agent_invalid_result"
            if log_entry.get("raw_result") is None and log_entry.get("raw_stdout"):
                failure_kind = "parse_error"
            mark_running_attempt_failed(
                state,
                log_entry=log_entry,
                task_id=current_task["id"],
                failure_kind=failure_kind,
                error_message=str(exc),
            )
            persist_runtime_state(state, persist_callback)
            return {
                "runtime_state": state,
                "stop_reason": "invalid_result",
                "final_task_id": current_task["id"],
            }

        memory_context = {
            "task": current_task,
            "task_id": current_task["id"],
            "proposed_status": result["status"],
            "summary": result["summary"],
            "allowed_statuses": allowed_statuses,
            "workspace_path": state["workspace_path"],
            "run_id": log_entry["run_id"],
        }

        # Memory producer: synthesize this task's OKF concept(s) into the run
        # bundle before the gate runs, so the gate validates the run's own
        # output. A producer failure fails open and is recorded.
        if memory_producer is not None:
            try:
                memory_producer(memory_context)
            except Exception as produce_exc:  # producing must never crash a run
                log_entry["memory_produce"] = {"error": str(produce_exc)}

        # Memory gate: deterministically check what this task wrote before its
        # transition fires. A clean pass leaves no trace (exact parity); only
        # an override or a gate error is recorded on the run log.
        if memory_gate is not None:
            gate_context = memory_context
            try:
                gate_decision = memory_gate(gate_context)
            except Exception as gate_exc:  # a broken gate must never crash a run (fail-open)
                log_entry["memory_gate"] = {"status": None, "gated": False, "error": str(gate_exc)}
            else:
                override_status = gate_decision.get("status") if isinstance(gate_decision, dict) else None
                if override_status and override_status != result["status"]:
                    gated_summary = result["summary"]
                    reason = gate_decision.get("reason")
                    if reason:
                        gated_summary = f"{gated_summary} [memory gate: {reason}]"
                    result = {"status": override_status, "summary": gated_summary}
                    log_entry["validated_result"] = result
                    log_entry["memory_gate"] = gate_decision

        prior_status = latest_task_status(state["history"], current_task["id"])
        history_entry = {
            "task_id": current_task["id"],
            "from_status": prior_status,
            "to_status": result["status"],
            "summary": result["summary"],
            "actor": str(agent["id"]),
            "run_id": log_entry["run_id"],
        }
        state["history"].append(history_entry)

        transition_target = current_task.get("transitions", {}).get(result["status"])
        log_entry["status"] = "completed"
        log_entry["validated_result"] = result
        log_entry["transition_target"] = transition_target
        state["active_run"] = None

        if transition_target is None:
            mark_running_attempt_failed(
                state,
                log_entry=log_entry,
                task_id=current_task["id"],
                failure_kind="missing_transition",
                error_message=f"task returned status {result['status']} with no transition mapping",
            )
            persist_runtime_state(state, persist_callback)
            return {
                "runtime_state": state,
                "stop_reason": "missing_transition",
                "final_task_id": current_task["id"],
            }

        if transition_target == "END":
            state["project_status"] = "completed"
            state["current_task_id"] = current_task["id"]
            persist_runtime_state(state, persist_callback)
            return {
                "runtime_state": state,
                "stop_reason": "end",
                "final_task_id": current_task["id"],
            }

        if transition_target == "WAIT":
            state["project_status"] = result["status"] if result["status"] in {"review", "needs_more_info", "on_hold"} else "on_hold"
            state["current_task_id"] = current_task["id"]
            state["pending_user_action"] = {
                "kind": "review_required" if result["status"] == "review" else "needs_input",
                "task_id": current_task["id"],
                "run_id": log_entry["run_id"],
                "message": result["summary"],
            }
            persist_runtime_state(state, persist_callback)
            return {
                "runtime_state": state,
                "stop_reason": "wait",
                "final_task_id": current_task["id"],
            }

        if transition_target not in task_index:
            mark_running_attempt_failed(
                state,
                log_entry=log_entry,
                task_id=current_task["id"],
                failure_kind="missing_transition",
                error_message=f"task returned transition target {transition_target} which does not exist",
            )
            persist_runtime_state(state, persist_callback)
            return {
                "runtime_state": state,
                "stop_reason": "missing_transition",
                "final_task_id": current_task["id"],
            }

        state["current_task_id"] = transition_target
        state["project_status"] = "in_progress"
        persist_runtime_state(state, persist_callback)

    state["project_status"] = "error"
    state["active_run"] = None
    persist_runtime_state(state, persist_callback)
    return {
        "runtime_state": state,
        "stop_reason": "max_steps_exceeded",
        "final_task_id": state.get("current_task_id"),
    }


class FixtureDispatcher:
    def __init__(self, responses: Dict[str, List[Dict[str, Any]]]):
        self.responses = {task_id: list(values) for task_id, values in responses.items()}

    def __call__(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        task_id = payload["task"]["id"]
        queue = self.responses.get(task_id)
        if not queue:
            raise ExecutionPassError(f"No fixture response available for task {task_id}.")
        return queue.pop(0)


def main() -> int:
    parser = argparse.ArgumentParser(description="Run the alpha execution pass against an assigned graph.")
    parser.add_argument("registry_path")
    parser.add_argument("project_graph_path")
    parser.add_argument("runtime_state_path")
    parser.add_argument("responses_path", nargs="?", help="JSON object keyed by task id with lists of task results for fixture mode.")
    parser.add_argument("--dispatcher", choices=["fixture", "hermes"], default="fixture")
    parser.add_argument("--hermes-command", default="hermes")
    parser.add_argument("--output", dest="output_path")
    parser.add_argument(
        "--memory-gate-bundle",
        dest="memory_gate_bundle",
        help="Gate-only: validate this existing OKF bundle directory before each 'completed' transition fires.",
    )
    parser.add_argument(
        "--memory-bundle",
        dest="memory_bundle",
        help="Live mode: produce each task's OKF concept into this directory, then gate it (the run's own output).",
    )
    parser.add_argument(
        "--memory-gate-cli",
        dest="memory_gate_cli",
        default=None,
        help="Path to the okf-memory validate CLI (defaults to ../okf-memory/src/cli.js).",
    )
    args = parser.parse_args()

    if args.dispatcher == "fixture":
        if not args.responses_path:
            raise SystemExit("responses_path is required when --dispatcher=fixture")
        dispatcher = FixtureDispatcher(load_json(args.responses_path))
    else:
        dispatcher = lambda payload: dispatch_with_hermes(payload, hermes_command=args.hermes_command)

    runtime_state_file = Path(args.runtime_state_path)

    def persist_callback(state: Dict[str, Any]) -> None:
        runtime_state_file.write_text(json.dumps(state, indent=2) + "\n")

    memory_producer = None
    memory_gate = None
    # Live mode produces into a bundle and gates that same dir (the run's own
    # output); gate-only mode validates a pre-existing bundle.
    gate_bundle = args.memory_bundle or args.memory_gate_bundle
    if args.memory_bundle:
        from memory_producer import make_node_cli_memory_producer

        memory_producer = make_node_cli_memory_producer(bundle_dir=args.memory_bundle)
    if gate_bundle:
        from memory_gate import DEFAULT_CLI_PATH, make_node_cli_memory_gate

        memory_gate = make_node_cli_memory_gate(
            bundle_path_for=lambda _context, _bundle=gate_bundle: _bundle,
            cli_path=args.memory_gate_cli or DEFAULT_CLI_PATH,
        )

    result = run_execution_pass(
        project_graph=load_json(args.project_graph_path),
        registry=load_json(args.registry_path),
        runtime_state=load_json(args.runtime_state_path),
        dispatcher=dispatcher,
        persist_callback=persist_callback,
        memory_producer=memory_producer,
        memory_gate=memory_gate,
    )

    payload = json.dumps(result, indent=2) + "\n"
    if args.output_path:
        Path(args.output_path).write_text(payload)
    else:
        print(payload, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
