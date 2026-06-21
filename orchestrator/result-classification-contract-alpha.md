# Result Classification Contract — alpha

How a task's result is split into **outcome** and **context**, and how the
orchestrator routes each — deterministically, without guessing. Routing is
declared on the **task**, not the agent.

Related:
- `alpha-project-graph-ir.md` (the task-level `result_kind` field)
- `agent-registry-json-schema.md` (agents carry behavior only — no `result_kind`)
- `workspace-io-convention-alpha.md` (where tasks read/write — by convention)
- `../okf-memory/docs/OKF-MEMORY-PROFILE.md` (what context artifacts are)
- `../okf-memory/docs/GATE.md` (gating context before it enters the store)

## Two planes

Work in this system runs on two planes that must not be conflated:

- **Work plane** — the deliverable being built (code, patches). Owned by
  **agents**, living in the run's shared workspace (located by convention, not
  declared on the task). Not OKF.
- **Context plane** — the durable knowledge that informs the work (review
  feedback, decisions, rationale, constraints discovered). Owned by the
  **orchestrator**, stored as OKF. Outlives the task; accumulates across runs.

Agents are stateless with respect to context: an agent is
`(prompt-with-context, inputs) -> (outputs, result)`. It never reads or
writes the OKF store. The orchestrator manages context *around* the agent.

### The test: artifact, or knowledge about an artifact?

The line between the planes is **not** "was a file produced" (both produce
files). It is:

> **Outcome = the artifact itself. Context = knowledge about artifacts.**

Knowledge about artifacts runs in two directions, and both are context:

- **descriptive** — knowledge *of* an existing artifact (a review, analysis)
- **prescriptive** — knowledge *for* a future artifact (a design, a spec)

So `code` and `tests` are typically outcome (deliverable components); `design`
and `spec` are typically context (prescriptive knowledge, even though they are
produced documents); a `review` is typically context (descriptive knowledge).

Crucially, "typically" is load-bearing: the kind is **goal-relative**. If a
design *is* the deliverable, it is outcome. If you sell code reviews, the
review is the outcome. The goal lives in the process — so the kind is declared
on the **task**, not the agent.

## A result is two streams

The result of a task is not one thing. It carries:

- an **outcome delta** → the work plane (via `outputs`), and/or
- a **context delta** → the OKF store.

These are lopsided by role. A reviewer's outcome delta is essentially just a
routing verdict; its substance is a context delta (the feedback), which must
reach the *next* task — and does, through prompt construction (retrieval). An
implementer's result is mostly outcome delta, occasionally with a context note.

## Classification is declared on the task, not inferred — and not on the agent

Routing must not be guessed. But it also does **not** belong on the agent,
because **outcome-vs-context is goal-relative all the way down** — there is no
genuinely intrinsic case. A review is *context* when you ship code and the
*outcome* when the deliverable is the review. So no agent has a fixed kind to
declare; a per-agent kind would force duplicate agents for the goal-relative
cases and still be wrong in some goal.

Routing is therefore a property of the **task** — the node's role in the
process graph — not the transform plugged into it. The **task** declares
`result_kind` (`context` | `outcome`); the **agent** declares only its
behavior. This reuses the response-contract mechanism
(`execution_pass.derive_response_contract`), which already makes the
orchestrator act deterministically on declared fields (e.g. `semantic_rules`
forcing `error` from `blocking_findings`).

### Two senses of "return type" (why kind isn't on the agent)

- **Output shape** — a reviewer emits findings, an implementer emits code.
  Intrinsic to the agent — but it *is* the agent's behavior, so it needs no
  separate field. The agent already *is* its output shape.
- **Routing kind** (`context` | `outcome`) — role/destination, goal-relative,
  owned by the task.

Shape is implied by behavior; kind belongs to the task. So there is no agent
`result_kind` at all.

### Agents are behavior transforms (no multi-behavior agents)

An agent is a behavior-defined transform: `(context + inputs) -> result`.
Decomposition is by **behavior** — `spec`, `tests`, `impl`, `review` are
different behaviors → different agents (the former multi-skill
`python-engineer`/`js-engineer` were split into `*-spec`/`*-tests`/`*-impl`).
This is independent of routing: the *same* transform can be routed as
`context` in one task and `outcome` in another, with **no duplicate agents**.

Typical routings (declared per task): a `*-spec` task → `context`; a `review`
task → `context`; a `*-tests` or `*-impl` task → `outcome`. (Tests are
`outcome` — shipped deliverable components; contestable only if you treat
tests as executable spec rather than shipped product.)

## Routing (the orchestrator's job)

```
task declares result_kind
        ↓
agent returns a structured result (payload included)
        ↓
orchestrator routes by the task's result_kind:
   context  → commit the context delta to the OKF store, then GATE it
   outcome  → advance the work plane (the run's shared workspace)
```

The **gate** (okf-memory Tier-1 validation) validates the context delta
*before* it enters the store — never the outcome.

## Response-contract extension (spec)

When a **task** declares `result_kind`, the derived response contract carries
it so the agent returns the appropriate payload:

- `context` → the structured result includes the context content (the
  `summary`/feedback at minimum) the orchestrator turns into an OKF concept.
- `outcome` → the result references the work it advanced; no context delta.

Runtime-neutral: `execution_pass` and the runtime queue each adopt it at their
own dispatch seam; routing itself is not implemented yet — this specifies the
shared contract.

## Scope and non-goals

- Applies to **execution** tasks. Planner/assignment operate at the
  specification layer (they produce the graph), not routed work products.
- Does not specify how the context delta is shaped into an OKF concept, nor
  the memory policy (eviction/supersession). Those are the next open pieces.
