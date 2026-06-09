# Alpha Execution Loop

## Goal
Define the alpha orchestrator loop from project description intake through planning, review, task dispatch, transition handling, and terminal completion.

## Scope
This document defines runtime behavior for alpha.

It assumes:
- project graph IR is the planning artifact
- tasks are nodes
- transitions map result/status keys to next task IDs or sentinels
- runtime state lives outside the graph
- agent execution uses computed prompts and structured JSON results

## High-level loop
1. receive project description
2. select planner agent from registry
3. produce project graph IR
4. validate the IR
5. optionally run assignment pass or accept planner-proposed assignments
6. request user review before first task delegation
7. if approved, select the current task
8. build computed prompt for that task and its assigned agent
9. execute the agent
10. validate the result
11. resolve next transition from the current task
12. continue until `END`, `WAIT`, or unrecoverable failure

## Phase 1: Intake and planning
When a project description is received:
- orchestrator loads the agent registry
- orchestrator selects the planner agent
- planner agent returns alpha project graph IR
- orchestrator validates schema and graph coherence

Validation must at least check:
- required top-level fields exist
- task IDs are unique
- transition keys come from the canonical task-status vocabulary and only use the workflow-relevant subset
- transition targets refer to existing task IDs or valid sentinels
- graph is not empty

If validation fails:
- stop
- surface validation errors for manual review or replanning

## Phase 2: Assignment
After a valid graph exists:
- orchestrator either accepts planner-proposed assignments
- or runs a separate assignment pass against the registry

Alpha recommendation:
- allow planner to propose assignments
- keep assignment conceptually separable from planning

If a task has no usable assignment:
- stop before execution
- require user/orchestrator intervention

## Phase 3: Review gate
Before first delegation:
- orchestrator presents the project and tasks for review
- user/stakeholder approves or requests changes

If review requests changes:
- return to planning/replanning
- do not dispatch any task yet

If approved:
- project becomes executable

This is the required initial gate for alpha.

## Phase 4: Current task selection
Once execution starts, the orchestrator selects the current task.

Alpha selection rule:
- begin with the first task designated by the graph entry point
- after that, current task is determined by transition lookup from the previously completed task result

Note:
- current task is runtime state
- current task is not stored in the planning graph itself

## Phase 5: Task dispatch
For the current task:
- resolve assigned agent
- build computed prompt using project summary, current task, agent profile, and relevant context
- execute the agent
- capture prompt, result, stdout, stderr, and timestamps

Agent result must be structured JSON and include at least:
- `status`
- `summary`
- `output_artifact_ref`
- `output`
- `notes`

If result validation fails:
- stop
- require manual/orchestrator intervention or retry policy

## Phase 6: Transition resolution
After a valid task result is returned:
- read `result.status`
- look up `current_task.transitions[result.status]`

Possible outcomes:
- next task ID
- `END`
- `WAIT`
- missing transition

### next task ID
If the transition target is another task ID:
- set that task as the current task
- continue execution

### END
If the transition target is `END`:
- execution is terminal
- orchestrator derives project outcome from final state/artifacts
- project completes successfully

### WAIT
If the transition target is `WAIT`:
- execution pauses
- user/orchestrator action is required before continuing
- project remains incomplete and paused pending follow-up

### missing transition
If no transition exists for the returned status:
- stop
- treat as manual intervention required

Alpha recommendation:
- do not invent fallback transitions automatically

## Review and rework loops
Alpha supports loops through transition mappings.

Example:
- `run_tests.completed -> review_code`
- `run_tests.error -> implementation`
- `review_code.needs_more_info -> WAIT`
- `review_code.completed -> END`

This means:
- an execution problem can reopen implementation by transition
- review can pause for stakeholder follow-up by transition
- successful review ends the flow

The orchestrator does not need a separate loop language.
Loops are expressed by transitions to prior task IDs.

## Error handling
Alpha should distinguish at least these cases:

### planning failure
- planner fails to produce valid IR
- stop before review/execution

### assignment failure
- no valid agent available for a task
- stop before dispatching that task

### execution failure
- agent returns `error`
- use transition if defined
- otherwise stop and require intervention

### result contract failure
- agent output is not valid structured result JSON
- stop and require intervention or retry

### transition failure
- returned status has no transition mapping
- stop and require intervention

## Stop conditions
Execution stops when any of the following occurs:
- transition target is `END`
- transition target is `WAIT`
- planner output is invalid
- task assignment is unresolved
- agent result is invalid
- no transition exists for returned status
- orchestrator encounters unrecoverable error

## Runtime state the orchestrator must track
Outside the project graph, the orchestrator should track at least:
- current task ID
- current project lifecycle status
- latest task result
- produced artifact refs
- review/approval state
- execution log entries

This runtime state should not be embedded into the planning graph for alpha.

## Relationship to SQLite
Later, this runtime loop maps naturally to SQLite:
- project/task lifecycle -> `projects`, `tasks`
- execution records -> `agent_runs`
- final derived outcome -> `outcomes`
- status and assignment changes -> `project_history`, `task_history`

## Recommendations

### 1. Keep the graph static during a single execution pass
Do not mutate graph structure while running unless explicitly entering a replanning flow.

### 2. Keep transitions deterministic
Transitions should be direct status-to-target mappings, not executable rule programs.

### 3. Treat planner/replanner as explicit phases
If the user requests changes to the plan, run planning again rather than mutating execution semantics ad hoc.

### 4. Validate both graph and agent results
Validation is needed both before execution and after each task result.

### 5. Log computed prompt and structured result for every run
This will make replay and persistence much easier later.

### 6. Do not infer next steps from prose
Only the structured result status should drive transition lookup.

## Open questions
- how the first task / graph entry point should be determined explicitly
- whether alpha needs retry semantics beyond manual intervention
- whether `WAIT` always implies user action or may also mean orchestrator-side dependency resolution
- how replanning should replace or version an already-reviewed graph
