# Assignment Pass Contract for Alpha Project Graph IR

## Goal
Define the alpha assignment pass that runs after planner output has been reviewed and approved, and before execution begins.

The assignment pass resolves tasks against the current agent registry without changing the workflow structure produced by the planner.

## Position in the workflow
The intended alpha flow is:
1. user provides project description
2. planner produces project graph IR
3. orchestrator validates planner output
4. stakeholder/user reviews and approves the plan
5. assignment pass resolves task-to-agent mapping
6. orchestrator executes tasks using the resolved assignments

This keeps planning, approval, assignment, and execution as separate concerns.

## Assignment pass responsibility
The assignment pass is responsible for:
- reading an approved project graph
- reading the current agent registry
- selecting the best available enabled agent for each task when possible
- recording a deterministic assignment result per task
- explaining why a task was assigned, left unassigned, or marked conflicted

The assignment pass is not responsible for:
- rewriting the workflow structure
- changing task titles or descriptions
- changing transitions
- executing any task
- recording runtime task state
- recording task history or run logs

## Inputs
The assignment pass consumes:
- an approved project graph IR
- the current agent registry
- an assignment policy

### Approved project graph shape
The assignment pass expects the planner graph to already be valid alpha project graph IR.

Minimum expected fields:
- `version`
- `project.title`
- `project.description`
- `tasks[]`

Each task must have at least:
- `id`
- `title`
- `description`
- `input_artifact_ref`
- `output_artifact_ref`
- `transitions`

If planner-provided assignment hints exist, they are advisory only.

## Assignment policy
Recommended alpha policy shape:

```json
{
  "allow_unassigned": true,
  "require_enabled_agent": true,
  "require_single_assignment_per_task": true
}
```

### Policy meanings
- `allow_unassigned`
  - if true, tasks may remain unresolved when no acceptable agent match exists
  - if false, the pass should fail or stop when a task cannot be assigned
- `require_enabled_agent`
  - if true, disabled agents must never be assigned
- `require_single_assignment_per_task`
  - if true, each task gets at most one assigned agent in alpha

## Registry fields used by assignment
The assignment pass should evaluate agents using fields already present in the alpha registry:
- `id`
- `name`
- `role`
- `instructions`
- `toolsets`
- `skills`
- `constraints`
- `enabled`
- `description`

## Output shape
The assignment pass emits a wrapper object with the resolved graph and a summary.

```json
{
  "version": "1.0",
  "project_graph": {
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
        "input_artifact_ref": "string|null",
        "output_artifact_ref": "string|null",
        "assignment_resolution": {
          "assigned_agent_id": 0,
          "status": "assigned|unassigned|conflict",
          "reason": "string",
          "resolver": "assignment-pass"
        },
        "transitions": {}
      }
    ]
  },
  "summary": {
    "assigned_tasks": 0,
    "unassigned_tasks": 0,
    "conflicted_tasks": 0
  }
}
```

## Assignment resolution fields
Each task receives an `assignment_resolution` object.

### `assigned_agent_id`
- integer agent ID when assigned
- `null` when unresolved or conflicted

### `status`
Allowed alpha values:
- `assigned`
- `unassigned`
- `conflict`

### `reason`
Short human-readable explanation of why the task received its assignment result.

Examples:
- `Matched design-doc task to the only enabled designer agent with the design-doc skill.`
- `No enabled engineer matched the Python-specific downstream task.`
- `Both js-engineer and python-engineer appeared equally plausible because the task did not specify a target language.`

### `resolver`
For alpha this should always be:
- `assignment-pass`

## Matching principles
The assignment pass should be deterministic and conservative.

Use evidence from:
- task title
- task description
- artifact refs when helpful
- planner hints if present
- agent role
- agent skills
- agent constraints
- agent description
- enabled flag

Do not use:
- runtime state
- past execution outcomes
- freeform guessing detached from task text and registry data

## Recommended alpha heuristics
Use simple deterministic heuristics first.

### 1. Stage matching
Infer the task stage from title/description and match against likely skills:
- design-doc tasks -> agents with `design-doc`
- spec tasks -> agents with `spec`
- tests tasks -> agents with `tests`
- implementation tasks -> agents with `implementation`

### 2. Language matching
Infer language from task text when possible.

Examples:
- `JavaScript`, `JS`, `Node`, `ESM` -> prefer `js-engineer`
- `Python`, `PyPI`, `pytest` -> prefer `python-engineer`

If no language can be inferred for a downstream engineering task, the task may remain `unassigned` or become `conflict` depending on how many plausible engineers exist.

### 3. Role matching
Prefer role-compatible agents when role intent is clear.

Examples:
- language-agnostic design-doc work -> `designer`
- downstream language-specific code work -> `engineer`

### 4. Enabled-only filtering
If `require_enabled_agent = true`, ignore disabled agents entirely.

### 5. Single winner rule
If one agent is clearly the best match, assign it.
If multiple enabled agents remain equally plausible and no deterministic tie-break is available, set `status = conflict`.
If no acceptable match exists, set `status = unassigned`.

## Tie-breaking guidance
For alpha, prefer explicit determinism over hidden ranking logic.

Recommended order:
1. exact stage/skill match
2. exact language match from task text and agent specialization
3. exact role match
4. if still tied, return `conflict`

Do not invent arbitrary scoring systems unless they are documented and testable.

## Planner hint handling
If the planner emits a proposed assignment or assignment hint:
- treat it as advisory only
- validate it against the current enabled registry
- keep it only if it remains a valid best-fit choice
- do not let stale planner hints override the registry or assignment policy

## Invariants
The assignment pass must preserve these invariants:
- task order is unchanged
- task IDs are unchanged
- task titles and descriptions are unchanged
- transitions are unchanged
- project metadata is unchanged
- exactly one `assignment_resolution` object is added per task

## Failure modes
The assignment pass should surface these distinctly:

### Unassigned
Use when no acceptable enabled agent matches the task.

### Conflict
Use when multiple agents are equally plausible and deterministic selection is not possible.

### Invalid input
Stop before assignment if:
- the graph is structurally invalid
- required registry fields are missing
- policy requires assignment but no valid assignment is possible

## Example alpha behavior with current roster
Given a registry like:
- `project-planner`
- `design-doc-drafter`
- `js-engineer`
- `python-engineer`

Expected outcomes:
- `Write language-agnostic design doc` -> `design-doc-drafter`
- `Write JavaScript spec` -> `js-engineer`
- `Write Python tests` -> `python-engineer`
- `Implement billing library` with no language -> likely `conflict` if both language engineers are otherwise plausible
- `Implement Go service` -> `unassigned` if no Go engineer exists

## Acceptance criteria
The alpha assignment pass is ready when:
- it consumes approved planner IR and the current agent registry
- it adds deterministic `assignment_resolution` objects without mutating workflow structure
- it respects enabled/disabled agent state
- it can distinguish `assigned`, `unassigned`, and `conflict`
- it produces clear reasons for each task outcome
- it supports your current roster cleanly for design-doc, JavaScript, and Python cases
- it remains conceptually separate from both planning and execution

## Next step
After this contract is accepted, the next artifacts should be:
1. assignment agent registry entry
2. assignment test matrix
3. sample assignment-pass input/output fixtures
