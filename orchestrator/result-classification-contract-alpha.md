# Result Classification Contract — alpha

How an execution agent's result is split into **outcome** and **context**,
and how the orchestrator routes each — deterministically, without guessing.

Related:
- `agent-registry-json-schema.md` (the `result_kind` field)
- `../okf-memory/docs/OKF-MEMORY-PROFILE.md` (what context artifacts are)
- `../okf-memory/docs/GATE.md` (gating context before it enters the store)

## Two planes

Work in this system runs on two planes that must not be conflated:

- **Work plane** — the deliverable being built (code, patches). Owned by
  **agents**, carried by the task's `inputs`/`outputs`. Not OKF.
- **Context plane** — the durable knowledge that informs the work (review
  feedback, decisions, rationale, constraints discovered). Owned by the
  **orchestrator**, stored as OKF. Outlives the task; accumulates across
  runs.

Agents are stateless with respect to context: an agent is
`(prompt-with-context, inputs) -> (outputs, result)`. It never reads or
writes the OKF store. The orchestrator manages context *around* the agent.

### The test: artifact, or knowledge about an artifact?

The line between the planes is **not** "was a file produced" (both planes
produce files). It is:

> **Outcome = the artifact itself. Context = knowledge about artifacts.**

Knowledge about artifacts runs in two directions, and both are context:

- **descriptive** — knowledge *of* an existing artifact (a review, analysis)
- **prescriptive** — knowledge *for* a future artifact (a design, a spec)

So `code` and `tests` are outcome (they are deliverable components);
`design` and `spec` are context (prescriptive knowledge, even though they
are produced documents); a `review` is context (descriptive knowledge).
This is why a spec is context despite being a written file — it is
knowledge *for* the artifact, not the artifact.

Goal-relativity falls out cleanly: if a design *is* the deliverable, it
becomes outcome — because then it genuinely is the artifact, not knowledge
about one. Same test, different goal (handled by separate agents).

## A result is two streams

The result of a task is not one thing. It carries:

- an **outcome delta** → the work plane (via `outputs`), and/or
- a **context delta** → the OKF store.

These are lopsided by role. A reviewer's outcome delta is essentially just
a routing verdict; its substance is a context delta (the feedback), which
must reach the *next* task — and does, through prompt construction
(retrieval). An implementer's result is mostly outcome delta, occasionally
with a context note (a decision worth keeping).

## Classification is declared, not inferred

The orchestrator must not guess which stream a result belongs to. The agent
**definition** declares it via `result_kind` (`context` | `outcome`), and
the agent returns **structured output** carrying the payload. This reuses
two existing mechanisms:

- the **agent registry** (a new `result_kind` field), and
- the **response contract** (`execution_pass.derive_response_contract`),
  which already makes the orchestrator act deterministically on structured
  result fields — e.g. `semantic_rules` forcing `error` from
  `blocking_findings`. Routing by `result_kind` is the same pattern.

### Goal-relativity → separate durable agents

Whether a capability is context or outcome can depend on the goal (a design
doc is context when shipping code, outcome when the design *is* the
deliverable). This is handled by defining **separate durable agents**, one
per `result_kind`, chosen at assignment — not a per-task override. It keeps
`result_kind` static and uses the registry as intended. The cost is
definition drift between thin variants; revisit a task-level override only
if that drift becomes real.

### No multi-purpose agents (agents are transforms)

An agent is a **behavior-defined transform**:
`(context + inputs) -> result of a single declared kind`. So `result_kind`
is part of the transform's *type signature*, not a tag bolted on — a
transform that would emit two kinds of result is, by definition, two
transforms. Multi-purpose agents are not permitted.

**Resolved and applied:** the former multi-skill `python-engineer` and
`js-engineer` were decomposed into `python-spec`/`python-tests`/
`python-impl` and `js-spec`/`js-tests`/`js-impl`.

Decomposition is by *behavior*, not by `result_kind`: distinct transforms
may share a kind (`*-tests` and `*-impl` are both `outcome`); the rule is
only that no single transform spans two. `result_kind` assignments:
`*-spec` and `design-doc-drafter` and `code-reviewer` -> `context`;
`*-impl` and `*-tests` -> `outcome`.

> Note on `*-tests`: tests are classified `outcome` because they are part
> of the shipped deliverable and advance it. This is the one assignment
> most reasonably contestable — if tests are treated as executable
> specification (verification knowledge) rather than shipped product, they
> become `context`. Flagged as a one-field flip.

## Routing (the orchestrator's job)

```
agent definition declares result_kind
        ↓
agent returns structured result (payload included)
        ↓
orchestrator routes by result_kind:
   context  → commit context delta to the OKF store, then GATE it
   outcome  → advance the work plane via outputs (existing behavior)
```

The **gate** (okf-memory Tier-1 validation) now has a precise job: validate
the context delta *before* it enters the store — not the outcome.

## Response-contract extension (spec)

When a task is assigned to an agent with a declared `result_kind`, the
derived response contract SHOULD carry it, so the agent knows to return the
appropriate payload:

- `result_kind: context` → the structured result includes the context
  content the orchestrator will turn into an OKF concept (the
  `summary`/feedback at minimum).
- `result_kind: outcome` → the result references the work it advanced; no
  context delta is expected.

Implementation note: this contract is runtime-neutral. The orchestrator
(`execution_pass`) and the runtime queue (`runtime-queue`) each adopt it at
their own dispatch seam; neither the classification nor the routing is
implemented yet — this document specifies the contract they will share.

## Scope and non-goals

- Applies to **execution** agents only. Planner/assignment agents operate
  at the specification layer and do not declare `result_kind`.
- Does **not** specify *how* the context delta is shaped into an OKF
  concept, nor the memory policy (eviction/supersession). Those are the
  next open pieces.
