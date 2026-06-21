# Workspace & I/O Convention — alpha

Defines where every task reads and writes **by convention**, so tasks do not
declare explicit artifact paths. A task carries only behavior (its agent),
routing (`result_kind`), and control flow (`transitions`); *locations* are
computed from the run's workspace + the task identity.

Related: `alpha-project-graph-ir.md` (task shape),
`result-classification-contract-alpha.md` (`result_kind` / two planes),
`../okf-memory/docs/OKF-MEMORY-PROFILE.md` (context concepts).

## The per-instance root (already exists; not on the task)

Each process **instance** (run) has a unique workspace directory. It lives at
the **run/project level**, never on the task or in the project graph:

- runtime-queue: `AgentProject.workspaceDir` (the concrete per-run project).
- orchestrator: `runtime_state.workspace_path` (required runtime-state field).

The project graph is planning IR and carries no path. Tasks inherit the root
from the run.

## Two planes, two location rules

`result_kind` selects the plane; the plane fixes the location rule.

### Outcome → the shared workspace tree
The deliverable being built lives directly in `<workspaceDir>/` (e.g. the
repo: `src/`, `tests/`). Outcome agents **read and write the shared tree as
needed** — the tree *is* the outcome; task ordering (`transitions`) sequences
who works on it. No per-task output path is declared.

### Context → the run's OKF bundle
Context-producing tasks write **one OKF concept** into the run's bundle at:

```
<workspaceDir>/.okf/<conceptId>.md
```

`conceptId` is derived from the task identity (and attempt — see below), e.g.
a review task `review_impl` on attempt 2 → `reviews/review_impl.r2`. The
producer writes it; the gate validates it before the run advances.

## Inputs are not declared either

- **Outcome inputs** = the shared workspace (whatever is present is available).
- **Context inputs** = **retrieval** from `<workspaceDir>/.okf/` (relevant
  concepts injected at prompt construction), not named by the task.

So neither inputs nor outputs are declared on the task; the run root +
convention + retrieval cover both.

## Re-entry & versioning (attempt id)

Conditional gates re-run tasks (review → revise loops). Each dispatch of a
task carries an **attempt** counter, and the convention includes it
(`...r1`, `...r2`), so:

- context concepts **version** across revisions instead of overwriting, and
- the feedback → revise lineage survives (which Bar 1.5 of the PoC measures).

## Provenance is derived, not declared

Dropping explicit refs must not lose lineage. The orchestrator **computes**
provenance from the graph + convention and stamps it onto each context
concept:

- `produced_by` = the task id; `run_id` = the run; attempt = re-entry counter.
- `derived_from` = the upstream tasks this task's stage depends on (from the
  task's position in the graph), resolved to their concept ids.

Provenance moves from *hand-declared* to *auto-derived* — still present,
still auditable, just not manually wired.

## Determinism note

Convention is **deterministic computation** (a fixed `root + id + attempt`
path), not model inference — so it does not violate "declared, not inferred,"
which governs *routing* (`result_kind`), not *location*. Routing stays
declared on the task; locations are computed; nothing is guessed.

## What the task no longer carries

Removed from the task shape: `input_artifact_ref`, `output_artifact_ref`.
A task is now: `id`, `title`, `description`, `proposed_assigned_agent_id`,
`result_kind`, `transitions`.
