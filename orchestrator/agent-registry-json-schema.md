# Agent Registry JSON Schema

## Goal
Define the alpha agent registry format as JSON while reusing the existing SQLite `agents` schema as closely as possible.

## Design direction
For alpha:
- agent definitions live as JSON files
- the orchestrator loads them from a configured directory
- the JSON shape is intentionally close to the SQLite `agents` table
- later, the same logical model can be persisted to SQLite without changing orchestrator concepts

## Registry loading
Recommended configuration:
- `AGENT_REGISTRY_DIR=/absolute/path/to/agents`

Alternative:
- `AGENT_REGISTRY_FILE=/absolute/path/to/agents.json`

Preferred alpha approach:
- one JSON file per agent in a registry directory

Why:
- simpler diffs
- easier incremental edits
- easier enable/disable by file changes
- cleaner path for future git-managed agent definitions

## JSON schema shape
The JSON schema repurposes the SQLite `agents` schema with minor naming cleanup.

SQLite field -> JSON field:
- `id` -> `id`
- `name` -> `name`
- `role` -> `role`
- `runtime_config_path` -> `runtime_config_path`
- `instructions` -> `instructions`
- `toolsets_json` -> `toolsets`
- `skills_json` -> `skills`
- `constraints_json` -> `constraints`
- `max_iterations` -> `max_iterations`
- `execution_strategy` -> `execution_strategy`
- `enabled` -> `enabled`
- `description` -> `description`

Alpha JSON omits persistence/audit-only fields:
- `created_by`
- `created_on`
- `last_updated_by`
- `last_updated_on`

Those remain persistence concerns, not registry-definition concerns.

## Canonical alpha JSON shape

```json
{
  "id": 1,
  "name": "project-planner",
  "role": "planner",
  "runtime_config_path": "agents/project-planner.md",
  "instructions": "Transform a natural-language project description into valid alpha.v1 project graph IR.",
  "toolsets": [],
  "skills": ["plan"],
  "constraints": [
    "Emit only valid alpha.v1 project graph IR",
    "Do not emit runtime state",
    "Use only allowed transition keys"
  ],
  "max_iterations": 8,
  "execution_strategy": "delegate",
  "enabled": true,
  "description": "Planner agent that converts project descriptions into project graph IR."
}
```

## Field definitions

### id
- integer
- unique within the registry
- stable identifier used for proposed assignment references

### name
- string
- human-readable unique name

### role
- string
- examples: `planner`, `designer`, `tester`, `implementer`, `reviewer`

### runtime_config_path
- string path to agent-specific prompt/config/instructions file
- may be relative to the registry/workspace convention used by the orchestrator

### instructions
- string
- direct behavioral instructions for the agent
- should be concise and role-specific

### toolsets
- array of strings
- mirrors `toolsets_json` from SQLite
- names the toolsets the agent is allowed to use

### skills
- array of strings
- mirrors `skills_json` from SQLite
- names Hermes skills the agent should load or rely on

### constraints
- array of strings
- mirrors `constraints_json` from SQLite
- captures explicit operating limits or output requirements

### max_iterations
- integer
- maximum internal iteration budget for the agent

### execution_strategy
- string enum
- allowed values for alpha:
  - `delegate`
  - `process`

### result_kind
- string enum
- allowed values: `context` | `outcome`
- declares how the orchestrator routes this agent's result (see
  "Result classification" below and
  `result-classification-contract-alpha.md`)
- applies to **execution** agents only; planner/assignment agents do not set it
- optional for alpha (execution agents SHOULD set it); absent means the
  orchestrator must fall back to a task-level declaration or treat the
  result as outcome

### enabled
- boolean
- `true` means available for selection
- `false` means registry entry exists but must not be selected

### description
- string
- short human-readable explanation of the agent’s purpose

## Required fields
Required for alpha:
- `id`
- `name`
- `role`
- `runtime_config_path`
- `instructions`
- `toolsets`
- `skills`
- `constraints`
- `max_iterations`
- `execution_strategy`
- `enabled`
- `description`

## Planner agent example

```json
{
  "id": 1,
  "name": "project-planner",
  "role": "planner",
  "runtime_config_path": "agents/project-planner.md",
  "instructions": "Transform a natural-language project description into valid alpha.v1 project graph IR using only allowed fields, allowed transition keys, and stable task IDs.",
  "toolsets": [],
  "skills": ["plan"],
  "constraints": [
    "Emit only valid alpha.v1 project graph IR",
    "Do not emit runtime state",
    "Do not emit extra top-level fields",
    "Use only allowed transition keys",
    "Use END and WAIT sentinels explicitly when needed"
  ],
  "max_iterations": 8,
  "execution_strategy": "delegate",
  "enabled": true,
  "description": "Planner agent used by the orchestrator as the first step after a project description is received."
}
```

## Result classification (result_kind)

An execution agent's result feeds two streams: the **outcome** (work toward
the deliverable — code, patches) and the **context** (durable OKF knowledge
that informs future work — e.g. review feedback). `result_kind` declares,
per agent, which stream that agent's result belongs to, so the orchestrator
routes deterministically instead of guessing — consistent with the
assignment pass's "refuse to guess" stance.

- `context` → the orchestrator commits the result's context delta to the
  OKF store (and gates it). Example: `code-reviewer` (feedback is context,
  not the deliverable).
- `outcome` → the result advances the work plane via the task's `outputs`.
  Example: an implementer.

Goal-relativity (the same capability being context in one project and
outcome in another) is handled by **separate durable agents** — one per
`result_kind` — selected at assignment time, rather than a per-task
override. This keeps `result_kind` a static field and uses the registry as
intended.

**No multi-purpose agents.** An agent is a *behavior-defined transform*:
`(context + inputs) -> result of a single declared kind`. `result_kind` is
therefore part of the transform's type signature — a transform that would
emit two kinds of result is two transforms. An agent whose skills span both
streams is not permitted and must be **decomposed** into single-skill,
single-`result_kind` agents.

This was applied to the registry: the former multi-skill `python-engineer`
and `js-engineer` (`spec` + `tests` + `implementation`) were decomposed
into `python-spec`/`python-tests`/`python-impl` and
`js-spec`/`js-tests`/`js-impl`.

Note: decomposition is by *behavior*, not by `result_kind`. Several
distinct transforms may share a `result_kind` (e.g. `*-tests` and `*-impl`
are both `outcome`); the rule is only that no single transform spans two.

## Orchestrator usage
When a project description is received:
1. orchestrator loads the registry from configured path
2. orchestrator selects the planner agent
3. planner agent produces project graph IR
4. orchestrator validates the IR
5. orchestrator may run assignment as a second pass
6. reviewed IR becomes the basis for execution

## Separation of concerns
Registry JSON defines:
- available agents
- role metadata
- constraints
- tool/skill access
- runtime config references

Registry JSON does not define:
- live assignment state
- task history
- run history
- agent execution results
- database audit metadata

## Relationship to SQLite
For alpha:
- JSON registry is the source of truth for agent definitions

Later:
- the same logical fields can be stored in SQLite `agents`
- orchestrator selection logic should depend on the logical agent shape, not the storage backend

This keeps the system portable across:
- JSON file registry
- SQLite registry
- future API-backed registry

## Open questions
- exact path resolution rules for `runtime_config_path`
- whether planner assignment should always be separate from task assignment
- whether role names should be standardized as enums or remain freeform strings
- whether `toolsets` and `skills` should be optional arrays or always required
