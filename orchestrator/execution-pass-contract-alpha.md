# Execution Pass Contract for Alpha Project Graph IR

## Goal
Define the alpha execution pass that runs assigned tasks against a shared project workspace and advances the approved project graph deterministically.

The execution pass is responsible for:
- selecting the current task from runtime state
- building the computed prompt for the assigned agent
- executing the agent against the shared workspace
- validating the returned task result
- recording the result as runtime history/context
- resolving the next transition from the returned status

The execution pass is not responsible for:
- generating or revising the project graph
- performing assignment resolution
- mutating graph structure during normal execution
- deriving the final project outcome before terminal completion

## Position in the workflow
The intended alpha flow is:
1. user provides project description
2. planner produces project graph IR
3. orchestrator validates planner output
4. user/stakeholder approves the plan
5. assignment pass resolves task-to-agent mapping
6. execution pass dispatches tasks sequentially from the approved assigned graph
7. execution stops at `END`, `WAIT`, invalid result, unresolved assignment, or unrecoverable error

This keeps planning, approval, assignment, and execution as separate concerns.

## Core execution model
Alpha execution uses one shared project workspace as the evolving material state of the project.

That means:
- agents read from the shared workspace
- agents write to the shared workspace
- the workspace is the canonical evolving result of the project
- the execution pass does not need a typed artifact model in alpha

Each task execution returns:
- `status`
- `summary`

Where:
- `status` is the machine-usable transition key
- `summary` is the required justification for the status change and the primary handoff message for the next agent or human

In alpha:
- control flow is driven by `status`
- handoff context is driven primarily by `summary`
- substantive work product lives in the shared workspace

## Required inputs
The execution pass consumes:
- an approved assigned project graph
- the current runtime state
- the current agent registry
- the shared workspace path

## Approved assigned graph requirements
The execution pass expects the project graph to already be valid and already carry assignment resolutions.

Minimum expected graph fields:
- `version`
- `project.title`
- `project.description`
- `tasks[]`
- `entry_task_id`

Each task must have at least:
- `id`
- `title`
- `description`
- `transitions`
- `assignment_resolution`

Each task `assignment_resolution` must include at least:
- `assigned_agent_id`
- `status`
- `reason`

Execution must not start unless the selected task has:
- `assignment_resolution.status = assigned`
- a valid `assigned_agent_id`

## Runtime state
Runtime state lives outside the planning graph.

Minimum alpha runtime state should now include both task-history context and execution-attempt durability metadata.

Recommended runtime state shape:
```json
{
  "workspace_path": "/absolute/path/to/workspace",
  "project_status": "ready|in_progress|review|needs_more_info|on_hold|cancelled|completed|error",
  "current_task_id": "string",
  "history": [
    {
      "task_id": "string",
      "from_status": "string|null",
      "to_status": "string",
      "summary": "string",
      "actor": "agent-id|user|orchestrator",
      "run_id": "string|null",
      "timestamp": "ISO-8601"
    }
  ],
  "run_log": [
    {
      "run_id": "string",
      "task_id": "string",
      "assigned_agent_id": 0,
      "attempt": 1,
      "started_at": "ISO-8601",
      "finished_at": "ISO-8601|null",
      "status": "running|completed|failed",
      "failure_kind": "agent_invalid_result|parse_error|dispatcher_error|runner_timeout|runner_terminated|missing_transition|workspace_write_error|user_aborted|unknown_execution_error|null",
      "task_execution_payload": {},
      "raw_stdout": "string|null",
      "raw_stderr": "string|null",
      "validated_result": {
        "status": "string",
        "summary": "string"
      },
      "synthetic_result": {
        "status": "needs_more_info|review|on_hold|error",
        "summary": "string",
        "failure_kind": "string",
        "system_generated": true
      },
      "transition_target": "string|null"
    }
  ],
  "active_run": {
    "run_id": "string",
    "task_id": "string",
    "assigned_agent_id": 0,
    "attempt": 1,
    "started_at": "ISO-8601"
  },
  "pending_user_action": {
    "kind": "execution_failure|review_required|needs_input|resume_decision",
    "task_id": "string",
    "run_id": "string",
    "message": "string"
  }
}
```

Notes:
- `current_task_id` is runtime state, not graph structure
- `history` is the semantic handoff/context surface for later tasks and humans
- `run_log` is the durable execution-attempt trail; a task dispatch should create its run-log entry before waiting on the agent result
- `active_run` indicates an in-flight attempt that was persisted before dispatch completion
- `pending_user_action` is the orchestrator-owned handoff object when execution stops for stakeholder intervention
- system failures must be representable even when the agent never returns valid JSON; use a system-generated `synthetic_result` for that case
- later this runtime state can map naturally to `task_history`, `project_history`, and `agent_runs` in SQLite

Concrete reference artifacts live under `examples/`:
- `examples/execution-runtime-state.schema.json`
- `examples/runtime-state.in-progress.example.json`
- `examples/runtime-state.failed-needs-more-info.example.json`

## Entry-point rule
Alpha uses an explicit graph entry point.

Required graph field:
- `entry_task_id`

Rules:
- `entry_task_id` must refer to an existing task ID
- the first dispatched task must be `entry_task_id`
- after that, the next task comes only from transition resolution

Do not infer the first task from array order or graph shape in alpha.

## Task dispatch input model
For the current task, the orchestrator builds a task execution payload from:
- project title and description
- current task title and description
- assigned agent profile
- shared workspace path
- relevant prior task context
- any task-local context already present in the graph

This payload should conform to the task execution schema defined by the execution pass.

Minimum task execution payload shape:
```json
{
  "project": {
    "title": "string",
    "description": "string"
  },
  "task": {
    "id": "string",
    "title": "string",
    "description": "string"
  },
  "assignment": {
    "assigned_agent_id": 0,
    "reason": "string"
  },
  "agent": {
    "id": 0,
    "name": "string",
    "role": "string",
    "instructions": "string",
    "constraints": [],
    "toolsets": [],
    "skills": []
  },
  "workspace_path": "/absolute/path/to/workspace",
  "task_context": {
    "history": [
      {
        "task_id": "string",
        "status": "string",
        "summary": "string",
        "actor": "string"
      }
    ]
  },
  "response_contract": {
    "required_fields": ["status", "summary"],
    "allowed_statuses": ["completed", "review", "needs_more_info", "on_hold", "error"]
  }
}
```

## Task-context selection
The execution pass should not dump the entire project context into every prompt.

For alpha, the orchestrator should derive a `task_context` object from project context.
`task_context` is the prompt-ready subset of project context that is material to the current task.

Typical `task_context` contents may include:
- `recent_history`: a short contiguous recent execution trail rather than only a single prior summary
- `same_task_prior_attempt`: the most recent summary for the same task if it is being revisited
- `triggering_handoff`: the most recent review, blocker, resume, or intervention summary that explains why the current task is running now

Alpha recommendation:
- keep this simple and explicit
- prefer a short recent execution trail over full replay
- prefer named fields over a flat untyped history slice when the prompt needs to distinguish handoff semantics

## Agent result contract
Every executed task must return structured JSON with exactly these required semantic fields:

```json
{
  "status": "one of task.response_contract.allowed_statuses",
  "summary": "string"
}
```

### `status`
Required.

Meaning:
- machine-usable task status update used for transition lookup and lifecycle writeback

Allowed alpha values should come from the canonical task statuses in `task-status-semantics-alpha.md`.

Practical rule:
- each task should declare or derive an explicit allowed subset for execution output
- common execution-emittable statuses are:
  - `completed`
  - `review`
  - `needs_more_info`
  - `on_hold`
  - `error`
- `ready` and `in_progress` are usually orchestrator-managed rather than agent-returned
- `cancelled` is usually stakeholder/admin-controlled rather than a normal agent execution result

The orchestrator should validate returned status against the current task's allowed subset before transition lookup.

### `summary`
Required.

Meaning:
- justification for why the task is now in this status
- primary handoff message for the next agent or human

Summary requirements:
- must not be empty
- should be 1-2 short sentences rather than a long paragraph
- first sentence should explain the concrete workspace/task-state reason the returned status is correct
- optional second sentence should carry only the most important handoff fact or next action
- should avoid meta phrasing such as `status is correct now`, `most important handoff fact`, or `next actor`

Examples:
- `Completed the language-specific spec in the workspace under docs/spec.md.`
- `Error while running the test stage: authentication edge cases for expired tokens are still missing.`
- `The implementation is ready for review in the shared workspace. Verify the SQL injection mitigation and pagination metadata against the spec.`
- `Needs more info: target deployment environment was not specified, so infrastructure values could not be finalized.`

## Result validation
The execution pass must validate every agent result before transition resolution.

Minimum validation rules:
- result is valid JSON
- `status` exists
- `summary` exists
- `status` is in the current task's allowed status subset
- `summary` is a non-empty string

If validation fails:
- stop execution
- record the failure in runtime state/logs
- require manual intervention or retry policy

Alpha recommendation:
- do not try to salvage malformed results automatically

## Transition resolution
After a valid result is returned:
1. read `result.status`
2. look up `current_task.transitions[result.status]`
3. resolve the target

Possible targets:
- another task ID
- `END`
- `WAIT`
- missing transition

### Next task ID
If the target is another task ID:
- set `current_task_id` to that task
- continue execution

### END
If the target is `END`:
- stop execution successfully
- mark runtime/project state terminal
- derive final project outcome later from the workspace and execution trail

### WAIT
If the target is `WAIT`:
- pause execution
- keep the workspace and runtime state intact
- require user or orchestrator intervention before continuing

### Missing transition
If no transition exists for the returned status:
- stop execution
- record manual intervention required

Alpha recommendation:
- do not invent fallback transitions automatically

## History and shared context behavior
After every valid task execution, the orchestrator should append a history record to shared runtime context.

Minimum history record shape:
```json
{
  "task_id": "string",
  "from_status": "string|null",
  "to_status": "string",
  "summary": "string",
  "actor": "agent-id",
  "run_id": "string|null"
}
```

Purpose of this record:
- audit the task status change
- preserve the status justification
- provide carry-forward context for later task dispatches

In alpha, this can live in orchestrator-managed shared context.
Later it should map naturally into database-backed task/project history.

## Stop conditions
Execution stops when any of the following occurs:
- transition target is `END`
- transition target is `WAIT`
- current task has no resolved assigned agent
- agent result is invalid
- returned status has no transition mapping
- orchestrator encounters unrecoverable runtime error

## Logging requirements
For every dispatched run, the orchestrator should log at least:
- current task ID
- assigned agent ID
- computed prompt or task execution payload
- raw structured result
- validation outcome
- resolved transition target
- timestamps

Alpha recommendation:
- keep prompt/result logging explicit because it will simplify replay, debugging, and later persistence wiring

## Retry policy
Alpha should default to conservative behavior.

Recommendation:
- no automatic retry policy by default
- malformed result -> stop
- unresolved assignment -> stop
- missing transition -> stop
- `on_hold`, `needs_more_info`, or `error` -> follow transition if present, otherwise stop

If retries are later added, they should be explicit runtime policy rather than implicit execution behavior.

## Relationship to the workspace and final outcome
The shared workspace is the evolving material state of the project during execution.

This means:
- task execution mutates the workspace
- summaries explain workflow movement
- the final project outcome is derived later from the terminal workspace state and execution history

The execution pass should not try to separately model every produced file or classify artifacts in alpha.

## Relationship to SQLite
Later, this execution model maps naturally into SQLite:
- runtime project/task state -> `projects`, `tasks`
- execution runs -> `agent_runs`
- final derived project result -> `outcomes`
- summaries/status changes -> `task_history`, `project_history`

## Recommendations
### 1. Keep the execution contract boring
Use only the smallest contract needed for deterministic runtime behavior:
- shared workspace
- status
- summary

### 2. Keep the graph static during a normal run
Do not rewrite task structure during execution unless explicitly entering replanning.

### 3. Treat summary as both status justification and handoff message
Do not introduce a separate `notes` field in alpha unless a concrete need appears.

### 4. Keep context assembly simple
Prefer a small relevant slice of prior summaries over full replay.

### 5. Keep transition logic explicit
Only returned `status` should drive graph advancement.

## Suggested first smoke coverage
A minimal execution runner should be tested against at least:
- happy path to `END`
- review loop reopening implementation
- error status with valid transition
- invalid structured result
- `WAIT` pause case
