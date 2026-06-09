# Semantic Validator Spec for Alpha Project Graph IR

## Goal
Define the semantic validation rules that run after JSON Schema validation for alpha project graph IR.

## Scope
This validator runs after structural/schema validation succeeds.

It is responsible for checking graph coherence and planner correctness that JSON Schema alone cannot enforce.

## Validation phases
1. structural validation
   - handled by `examples/alpha-project-graph.schema.json`
2. semantic validation
   - handled by the rules in this document

A graph is valid for alpha only if it passes both phases.

## Required semantic checks

### 1. Task IDs are unique
Rule:
- every task `id` must be unique within `tasks`

Failure example:
- two tasks both use `implementation`

Why:
- transitions depend on unique task identifiers

## 2. Reserved IDs are not used as task IDs
Rule:
- no task ID may equal `END` or `WAIT`

Why:
- these are reserved transition sentinels

## 3. Transition targets must resolve
Rule:
- every transition target must be either:
  - an existing task ID
  - `END`
  - `WAIT`

Failure example:
- `completed -> review_task` when no task with ID `review_task` exists

## 4. Transition keys must be from the allowed alpha set
Rule:
- every transition key must be one of:
  - `completed`
  - `failed`
  - `changes_requested`
  - `review`
  - `approved`

Why:
- orchestrator dispatch and transition lookup depend on a fixed vocabulary

## 5. Graph must contain at least one entry task
Rule:
- there must be at least one task that is not targeted by any other task transition
- this task is a candidate entry point

Alpha recommendation:
- if more than one entry task exists, treat that as valid but warn unless the planner explicitly intended multiple start points

Why:
- orchestrator needs a clear starting point

## 6. Graph must contain at least one terminal path
Rule:
- from at least one entry task, there must be a reachable path to:
  - `END`
  - or `WAIT`

Why:
- otherwise the graph has no meaningful stopping condition

## 7. Self-loops must be explicitly justified
Rule:
- a task transition that targets the same task ID is invalid by default
- if self-loops are ever allowed later, they should require explicit support

Alpha recommendation:
- reject self-loops for now

Why:
- they are easy planner mistakes and difficult to reason about without retry semantics

## 8. Unreachable tasks should fail or warn
Rule:
- every task should be reachable from at least one entry task

Alpha recommendation:
- unreachable tasks should fail validation

Why:
- unreachable tasks usually indicate planner error or dead graph fragments

## 9. Tasks should have at least one transition
Rule:
- every task should define at least one transition

Exception:
- none for alpha

Why:
- a task without transitions cannot advance or terminate cleanly

## 10. At least one execution path should be non-trivial
Rule:
- the graph should contain at least one path involving one or more task-to-task transitions before reaching `END` or `WAIT`

Why:
- protects against degenerate outputs that immediately terminate without useful work

## 11. Proposed assigned agents should be valid if present
Rule:
- if `proposed_assigned_agent_id` is not `null`, it must resolve against the loaded registry
- it should refer to an enabled agent

Alpha recommendation:
- disabled or missing agents should fail semantic validation before review/execution

## 12. Artifact refs should be syntactically consistent
Rule:
- if `input_artifact_ref` or `output_artifact_ref` is present, it should follow the agreed alpha convention

Alpha recommendation:
- require `artifact:<name>` format

Examples:
- valid: `artifact:tests`
- invalid: `tests_output`

Why:
- consistent refs make prompt building and downstream handling simpler

## 13. Planner output should not be empty or underspecified
Rule:
- project title must be non-empty
- there must be at least one task
- each task title must be non-empty
- each task description should be non-empty

Why:
- even if schema allows empty strings in some places, alpha planning should produce meaningful task descriptions

## 14. Terminal-only graphs should be rejected unless intentional
Rule:
- a graph where the only task transitions directly to `END` or `WAIT` with no meaningful work should fail or warn

Alpha recommendation:
- reject for now

Why:
- planner should produce an actionable graph, not a placeholder

## Derived validator outputs
The semantic validator should return a structured report.

Recommended shape:

```json
{
  "valid": true,
  "errors": [],
  "warnings": [],
  "derived": {
    "entry_task_ids": ["design_generic"],
    "reachable_task_ids": [
      "design_generic",
      "design_language",
      "write_tests",
      "implementation",
      "run_tests",
      "review_code"
    ],
    "terminal_targets": ["END", "WAIT"]
  }
}
```

## Error vs warning guidance

Use errors for:
- duplicate task IDs
- invalid transition targets
- invalid transition keys
- no entry task
- no terminal path
- unreachable tasks
- invalid assigned agent references
- reserved task IDs
- self-loops

Use warnings for:
- multiple entry tasks
- sparse transition coverage
- suspicious but not invalid artifact naming

## Example semantic validation checklist
A valid alpha graph should satisfy all of these:
- [ ] all task IDs unique
- [ ] no reserved task IDs used
- [ ] all transition keys allowed
- [ ] all transition targets resolvable
- [ ] at least one entry task
- [ ] at least one reachable terminal path
- [ ] no self-loops
- [ ] no unreachable tasks
- [ ] every task has at least one transition
- [ ] all assigned agents resolve if present
- [ ] artifact refs use expected convention

## Relationship to execution
Semantic validation should happen:
- after planner output is produced
- before user review
- again after assignment pass if assignments were updated

Why:
- review should be based on a coherent graph
- execution should not begin from a broken graph

## Recommendations

### 1. Keep validator deterministic
No model-based reasoning should be required for semantic validation.

### 2. Separate structural and semantic phases
JSON Schema handles syntax and required fields.
Semantic validation handles graph meaning.

### 3. Return all errors, not just the first
Planner refinement is easier when the full problem set is visible.

### 4. Derive entry tasks explicitly
Do not rely on task ordering alone if the graph semantics are transition-based.

### 5. Validate against the actual loaded registry
Agent references are only meaningful relative to the currently available enabled agents.

## Open questions
- whether multiple entry points should remain valid for alpha
- whether some warnings should be elevated to hard errors
- whether artifact ref validation should remain purely syntactic or gain semantic checks later
- whether the validator should enforce a maximum graph size for alpha simplicity
