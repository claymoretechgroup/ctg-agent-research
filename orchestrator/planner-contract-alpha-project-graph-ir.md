# Planner Contract for Alpha Project Graph IR

## Goal
Define exactly what the planner is allowed to emit when transforming a natural-language project description into alpha project graph IR.

## Planner responsibility
The planner is responsible for producing a coherent planning graph.

The planner may emit:
- one project object
- a set of tasks
- proposed assignments for those tasks
- transitions from each task to the next task ID or a sentinel

The planner is not responsible for:
- runtime execution state
- live task status
- retries or loop counters
- task run history
- review history
- database persistence details

## Output shape
The planner must emit an object with this shape:

```json
{
  "version": "alpha.v1",
  "project": {
    "title": "string",
    "description": "string"
  },
  "tasks": [
    {
      "id": "string",
      "title": "string",
      "description": "string",
      "proposed_assigned_agent_id": 1,
      "input_artifact_ref": null,
      "output_artifact_ref": "artifact:x",
      "transitions": {
        "completed": "next_task_id",
        "error": "WAIT"
      }
    }
  ]
}
```

## Allowed top-level fields
Required:
- `version`
- `project`
- `tasks`

No additional top-level fields are allowed in alpha.

## Project fields
Required:
- `title`
- `description`

Allowed fields:
- `title`
- `description`

No additional project fields are allowed in alpha.

## Task fields
Required:
- `id`
- `title`
- `description`
- `proposed_assigned_agent_id`
- `input_artifact_ref`
- `output_artifact_ref`
- `transitions`

Allowed fields:
- `id`
- `title`
- `description`
- `proposed_assigned_agent_id`
- `input_artifact_ref`
- `output_artifact_ref`
- `transitions`

No additional task fields are allowed in alpha.

## Task ID rules
- Must be unique within the graph
- Must be stable and readable
- Recommended format: lowercase snake_case or kebab-case
- Must not be `END` or `WAIT`

Examples:
- `design_generic`
- `design_language`
- `write_tests`
- `implementation`
- `review_code`

## Assignment rules
`proposed_assigned_agent_id`:
- may be an integer agent ID
- may be `null` if the planner cannot propose an assignment yet

The planner may propose assignments, but assignment remains conceptually separable from planning.

## Artifact reference rules — SUPERSEDED

> **Superseded:** tasks no longer carry `input_artifact_ref` /
> `output_artifact_ref`. I/O location is derived from the run workspace + task
> identity by convention, and each task declares `result_kind` for routing.
> See `alpha-project-graph-ir.md` (task shape) and
> `workspace-io-convention-alpha.md`. The planner emits **no** artifact refs.
>
> (Other examples in this doc that still show `artifact:*` refs are historical
> and pending reconciliation.)

## Transition rules
`transitions` is a mapping from a result key to either:
- another task ID
- `END`
- `WAIT`

Example:

```json
{
  "transitions": {
    "completed": "run_tests",
    "review": "run_tests_review",
    "error": "WAIT"
  }
}
```

## Allowed transition keys
Transition keys should come from the canonical task lifecycle vocabulary defined in `task-status-semantics-alpha.md`.

For alpha planning, the practical transition-key subset is:
- `completed`
- `review`
- `needs_more_info`
- `on_hold`
- `error`
- `cancelled`

Important notes:
- not every workflow needs every key
- planners should only emit the statuses that are meaningful for the specific task graph
- `ready` and `in_progress` are generally orchestration-managed lifecycle states, not planner transition keys

The planner must only use keys from this subset unless the status semantics documentation is explicitly revised.

## Transition target rules
Transition values must be one of:
- a valid task ID present in `tasks`
- `END`
- `WAIT`

Meaning:
- `END` = terminal propagation; project can be considered complete from this path
- `WAIT` = propagation stops pending user/orchestrator action

## Planner coherence requirements
The planner must ensure:
- every task ID is unique
- every non-sentinel transition target exists as a task ID
- at least one task is present
- at least one path can eventually reach `END` or `WAIT`
- no task transitions to itself unless the loop is intentional and meaningful
- descriptions are specific enough to compute delegation prompts later

## Planner behavior constraints
The planner may:
- decompose a project description into multiple tasks
- create review loops using transitions
- leave `proposed_assigned_agent_id` as `null` when unclear
- use `WAIT` where explicit human review or external intervention is required

The planner may not:
- emit runtime-only fields like live status or current step
- emit executable rule code
- emit arbitrary top-level metadata outside the allowed schema
- invent new transition keys outside the allowed set
- emit dangling transition targets

## Coding pipeline example

```json
{
  "version": "alpha.v1",
  "project": {
    "title": "Implement feature X",
    "description": "Generate and implement feature X through staged design, testing, implementation, and review."
  },
  "tasks": [
    {
      "id": "design_generic",
      "title": "Write language-agnostic design doc",
      "description": "Create a language-agnostic design document describing behavior and interfaces.",
      "proposed_assigned_agent_id": 1,
      "input_artifact_ref": null,
      "output_artifact_ref": "artifact:design_generic",
      "transitions": {
        "completed": "design_language",
        "error": "WAIT"
      }
    },
    {
      "id": "design_language",
      "title": "Write language-specific design doc",
      "description": "Transform the generic design into a language-specific design suitable for implementation.",
      "proposed_assigned_agent_id": 2,
      "input_artifact_ref": "artifact:design_generic",
      "output_artifact_ref": "artifact:design_language",
      "transitions": {
        "completed": "write_tests",
        "error": "WAIT"
      }
    },
    {
      "id": "write_tests",
      "title": "Write tests",
      "description": "Generate tests from the language-specific design.",
      "proposed_assigned_agent_id": 3,
      "input_artifact_ref": "artifact:design_language",
      "output_artifact_ref": "artifact:tests",
      "transitions": {
        "completed": "implementation",
        "error": "WAIT"
      }
    },
    {
      "id": "implementation",
      "title": "Implement code",
      "description": "Implement the feature to satisfy the design and tests.",
      "proposed_assigned_agent_id": 4,
      "input_artifact_ref": "artifact:tests",
      "output_artifact_ref": "artifact:implementation",
      "transitions": {
        "completed": "run_tests",
        "error": "WAIT"
      }
    },
    {
      "id": "run_tests",
      "title": "Run tests",
      "description": "Execute the generated test suite against the implementation.",
      "proposed_assigned_agent_id": 4,
      "input_artifact_ref": "artifact:implementation",
      "output_artifact_ref": "artifact:test_results",
      "transitions": {
        "completed": "review_code",
        "error": "implementation"
      }
    },
    {
      "id": "review_code",
      "title": "Review code quality",
      "description": "Review the implementation for quality and correctness.",
      "proposed_assigned_agent_id": 5,
      "input_artifact_ref": "artifact:implementation",
      "output_artifact_ref": "artifact:review_feedback",
      "transitions": {
        "completed": "END",
        "needs_more_info": "WAIT",
        "on_hold": "WAIT",
        "error": "implementation"
      }
    }
  ]
}
```

## Why this contract exists
This contract keeps planner output:
- deterministic
- mechanically validatable
- close to the existing project/task work model
- separate from runtime execution concerns

## Next likely follow-up
A validator should enforce:
- schema correctness
- unique task IDs
- valid transition targets
- allowed transition keys
- presence of required fields
