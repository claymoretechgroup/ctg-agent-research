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

## Result classification lives on the task, not the agent

Routing a result to the **outcome** stream (work plane) or the **context**
stream (OKF store) is a property of the **task**, not the agent — because
outcome-vs-context is goal-relative (a review is context when shipping code,
outcome when the review *is* the deliverable). So **agent definitions carry no
`result_kind` field.** The task declares it; see `alpha-project-graph-ir.md`
(the task `result_kind` field) and `result-classification-contract-alpha.md`.

Agents carry only **behavior**. The one rule the registry enforces here is
**no multi-behavior agents**: a transform does one behavior, so `spec`,
`tests`, `impl`, and `review` are separate agents. (The former multi-skill
`python-engineer`/`js-engineer` were decomposed into
`python-spec`/`python-tests`/`python-impl` and `js-spec`/`js-tests`/`js-impl`
accordingly.) Decomposition is by *behavior*; the same agent can be routed as
`context` or `outcome` by different tasks, with no duplication.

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
