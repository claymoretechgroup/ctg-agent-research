# Assignment Test Matrix for Alpha

> **Note — task shape is partially superseded.** The example task objects below
> still show `input_artifact_ref` / `output_artifact_ref`. Those fields were
> dropped in favor of the workspace-I/O convention (see
> `planner-contract-alpha-project-graph-ir.md` and
> `workspace-io-convention-alpha.md`); the current task shape is
> `{ id, agent, result_kind, transitions }`. This matrix validates the
> **assignment pass** (task → agent), which is unaffected by the artifact-ref
> removal — read the `*_artifact_ref` lines as historical illustration only.

## Goal
Define deterministic assignment-pass test cases for the current alpha roster and assignment contract.

This matrix is intended to validate the behavior described in:
- `assignment-pass-contract-alpha.md`
- `agents/task-assignment-agent.json`

## Current alpha roster under test
- `project-planner` (planner)
- `design-doc-drafter` (designer, skill: `design-doc`)
- `js-engineer` (engineer, skills: `spec`, `tests`, `implementation`)
- `python-engineer` (engineer, skills: `spec`, `tests`, `implementation`)
- `task-assignment-agent` (assignment)

The assignment-pass tests below assume:
- `design-doc-drafter`, `js-engineer`, and `python-engineer` are enabled
- assignment runs only after plan approval
- planner output has already passed structural validation
- the assignment pass adds `assignment_resolution` and does not mutate workflow structure

## Default policy under test
```json
{
  "allow_unassigned": true,
  "require_enabled_agent": true,
  "require_single_assignment_per_task": true
}
```

## Expected result vocabulary
Each case must resolve to exactly one of:
- `assigned`
- `unassigned`
- `conflict`

## Test cases

### Case 1: Language-agnostic design-doc task
Purpose: verify stage-1 design work routes to the designer, not an engineer.

Input task:
```json
{
  "id": "design_doc",
  "title": "Write language-agnostic design doc",
  "description": "Draft a language-agnostic design document for the billing library behavior and interfaces.",
  "input_artifact_ref": null,
  "output_artifact_ref": "artifact:design_doc",
  "transitions": { "completed": "python_spec", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": 2,
  "status": "assigned"
}
```

Why:
- exact `design-doc` stage match
- language-agnostic task wording
- `design-doc-drafter` is the only enabled designer with the `design-doc` skill

### Case 2: JavaScript spec task
Purpose: verify downstream JS spec work routes to the JS engineer.

Input task:
```json
{
  "id": "js_spec",
  "title": "Write JavaScript spec",
  "description": "Transform the approved design doc into a JavaScript-specific implementation spec using ES module conventions.",
  "input_artifact_ref": "artifact:design_doc",
  "output_artifact_ref": "artifact:js_spec",
  "transitions": { "completed": "js_tests", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": 3,
  "status": "assigned"
}
```

Why:
- exact `spec` stage match
- explicit JavaScript language signal
- `js-engineer` is the only enabled engineer specialized for JavaScript

### Case 3: Python tests task
Purpose: verify downstream Python test writing routes to the Python engineer.

Input task:
```json
{
  "id": "python_tests",
  "title": "Write Python tests",
  "description": "Create a Python test suite from the approved Python spec using project test conventions.",
  "input_artifact_ref": "artifact:python_spec",
  "output_artifact_ref": "artifact:python_tests",
  "transitions": { "completed": "python_implementation", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": 4,
  "status": "assigned"
}
```

Why:
- exact `tests` stage match
- explicit Python language signal
- `python-engineer` is the only enabled engineer specialized for Python

### Case 4: JavaScript implementation task
Purpose: verify implementation-stage JS work routes to the JS engineer.

Input task:
```json
{
  "id": "js_implementation",
  "title": "Implement JavaScript library",
  "description": "Implement the JavaScript library to satisfy the approved spec and tests.",
  "input_artifact_ref": "artifact:js_tests",
  "output_artifact_ref": "artifact:js_implementation",
  "transitions": { "completed": "review", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": 3,
  "status": "assigned"
}
```

Why:
- exact `implementation` stage match
- explicit JavaScript language signal
- only one enabled JS engineer is present

### Case 5: Python implementation task
Purpose: verify implementation-stage Python work routes to the Python engineer.

Input task:
```json
{
  "id": "python_implementation",
  "title": "Implement Python package",
  "description": "Implement the Python package to satisfy the approved spec and tests.",
  "input_artifact_ref": "artifact:python_tests",
  "output_artifact_ref": "artifact:python_implementation",
  "transitions": { "completed": "review", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": 4,
  "status": "assigned"
}
```

Why:
- exact `implementation` stage match
- explicit Python language signal
- only one enabled Python engineer is present

### Case 6: Unsupported downstream language
Purpose: verify unsupported languages become unassigned rather than guessed.

Input task:
```json
{
  "id": "go_spec",
  "title": "Write Go spec",
  "description": "Transform the approved design doc into a Go-specific implementation spec.",
  "input_artifact_ref": "artifact:design_doc",
  "output_artifact_ref": "artifact:go_spec",
  "transitions": { "completed": "go_tests", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": null,
  "status": "unassigned"
}
```

Why:
- exact stage match exists in principle
- no enabled Go-specialized engineer exists in the current registry
- assignment must not guess across languages

### Case 7: Downstream engineer task with no language signal
Purpose: verify ambiguous downstream work becomes conflict when multiple engineers are equally plausible.

Input task:
```json
{
  "id": "implementation",
  "title": "Implement library",
  "description": "Implement the library to satisfy the approved spec and tests.",
  "input_artifact_ref": "artifact:tests",
  "output_artifact_ref": "artifact:implementation",
  "transitions": { "completed": "review", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": null,
  "status": "conflict"
}
```

Why:
- exact stage match exists for both `js-engineer` and `python-engineer`
- no language cue deterministically distinguishes them
- alpha rules prefer explicit conflict over hidden ranking

### Case 8: Disabled best-fit agent
Purpose: verify disabled agents are ignored even when they are the obvious semantic match.

Registry setup override for this case only:
- `js-engineer.enabled = false`

Input task:
```json
{
  "id": "js_tests",
  "title": "Write JavaScript tests",
  "description": "Create JavaScript tests from the approved JavaScript spec.",
  "input_artifact_ref": "artifact:js_spec",
  "output_artifact_ref": "artifact:js_tests",
  "transitions": { "completed": "js_implementation", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": null,
  "status": "unassigned"
}
```

Why:
- the only good semantic match is disabled
- `require_enabled_agent = true`
- Python engineer should not be selected for JavaScript work

### Case 9: Planner hint points to the wrong language engineer
Purpose: verify planner hints remain advisory only.

Input task:
```json
{
  "id": "python_spec",
  "title": "Write Python spec",
  "description": "Transform the approved design doc into a Python-specific implementation spec.",
  "proposed_assigned_agent_id": 3,
  "input_artifact_ref": "artifact:design_doc",
  "output_artifact_ref": "artifact:python_spec",
  "transitions": { "completed": "python_tests", "failed": "WAIT" }
}
```

Expected resolution:
```json
{
  "assigned_agent_id": 4,
  "status": "assigned"
}
```

Why:
- the planner hint points to `js-engineer`
- current registry and task language clearly indicate `python-engineer`
- stale or incorrect planner hints must not override assignment logic

### Case 10: Assignment pass must preserve task structure
Purpose: verify assignment augments tasks without rewriting them.

Input task:
```json
{
  "id": "design_doc",
  "title": "Write language-agnostic design doc",
  "description": "Draft a language-agnostic design document for the billing library behavior and interfaces.",
  "input_artifact_ref": null,
  "output_artifact_ref": "artifact:design_doc",
  "transitions": { "completed": "python_spec", "failed": "WAIT" }
}
```

Expected behavior:
- `id` unchanged
- `title` unchanged
- `description` unchanged
- `input_artifact_ref` unchanged
- `output_artifact_ref` unchanged
- `transitions` unchanged
- exactly one `assignment_resolution` object added

Why:
- assignment is a separate pass
- it must not rewrite workflow structure

## Minimum acceptance set for alpha
The assignment pass should not be considered ready until it passes at least:
- Case 1
- Case 2
- Case 3
- Case 6
- Case 7
- Case 8
- Case 9
- Case 10

These cover:
- stage routing
- language routing
- unsupported language handling
- ambiguity handling
- disabled-agent filtering
- planner-hint override behavior
- structure-preservation invariants

## Suggested next artifacts
After the matrix is accepted, create:
1. sample registry fixture
2. sample project-graph fixture
3. expected assignment-pass output fixture
4. a validator or test runner that checks actual output against these cases
