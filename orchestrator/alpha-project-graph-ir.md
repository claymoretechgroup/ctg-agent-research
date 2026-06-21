# Alpha Project Graph IR

Related references:
- `work-model-schema-v1.sql`
- `planner-contract-alpha-project-graph-ir.md`
- `agent-registry-json-schema.md`
- `agent-prompt-builder-and-dispatch.md`
- `execution-loop-alpha.md`
- `semantic-validator-spec-alpha-project-graph.md`
- `examples/README.md`

## Goal
Document the current alpha IR direction for the agent orchestration framework.

## Current model

The project graph is a planning artifact, not runtime state.

- Project = graph container
- Task = node
- Transition = mapping from a task result/status key to the next task ID
- Outcome = derived from terminal propagation, not a node in the graph
- Runtime execution state lives outside the graph

## Scope of the graph

The graph defines:
- project metadata
- tasks
- proposed task assignments
- transitions between tasks

The graph does not define:
- live task status
- current execution pointer
- retry counters
- review history
- task run history
- orchestrator memory

## Task as node

Tasks should stay close to the existing work model and SQLite schema.

Minimal task shape:
- id
- title
- description
- proposed_assigned_agent_id
- result_kind (`context` | `outcome`) — how this task's result is routed
  (context → OKF store; outcome → work plane). A task property, not an agent
  property, because routing is goal-relative. See
  `result-classification-contract-alpha.md`.
- input_artifact_ref
- output_artifact_ref
- transitions

## Transition model

A transition maps a task result/status key to the next task ID or a sentinel.

Example:

```json
{
  "transitions": {
    "completed": "run_tests",
    "changes_requested": "implementation",
    "approved": "END",
    "review": "WAIT"
  }
}
```

### Transition targets
Allowed values for alpha:
- another task ID
- `END`
- `WAIT`

Why explicit sentinels instead of `null`:
- `null` is ambiguous
- `END` and `WAIT` are mechanically clear

## Why transitions instead of edge rules

We explicitly rejected executable edge-rule logic for alpha because it introduces ambiguity around:
- where rules execute
- what they can inspect
- how competing edges resolve
- how deterministic propagation remains

Instead, each task owns a deterministic transition table.

## Runtime split

Planning IR:
- project
- tasks
- transitions
- proposed assignments

Runtime/orchestrator state:
- current task being processed
- actual task status/results
- backtracking/re-entry while running
- review decisions and runtime memory

Persistence later:
- SQLite remains the durable source of truth for projects, tasks, runs, and history

## Minimal alpha schema sketch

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
      "result_kind": "context",
      "input_artifact_ref": null,
      "output_artifact_ref": "artifact:x",
      "transitions": {
        "completed": "next_task_id",
        "changes_requested": "prior_task_id",
        "approved": "END",
        "review": "WAIT"
      }
    }
  ]
}
```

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
        "failed": "WAIT"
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
        "failed": "WAIT"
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
        "failed": "WAIT"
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
        "failed": "WAIT"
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
        "failed": "implementation"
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
        "changes_requested": "implementation"
      }
    }
  ]
}
```

## Open questions

- Exact allowed transition keys for alpha
- Whether `WAIT` is needed immediately or only `END` plus task IDs
- Exact artifact reference conventions
- Whether assignment is always a second pass or may be bundled into final reviewed IR
- How reviewed IR maps into SQLite records after execution model stabilizes
