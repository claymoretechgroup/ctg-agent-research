# OKF Memory Integration — Roadmap

A living tracker that keeps implementation aligned with the settled design.
Update the checkboxes as items land. This document does **not** restate the
design — it points at the authoritative contracts and sequences the work.

## Goal

Fold OKF in as the memory model for the agentic **runtime** (the async
queue, `runtime-queue/`), so agents read and write durable,
model-independent context as they run — without coupling agents to the
memory store.

## Positioning

The goal is **process automation**, not memory management. Context (OKF) is
a first-class substrate *in service of* automating processes; RAG is the
retrieval mechanism *over* that substrate — a component, not a competitor.

So the comparison set is agentic process/workflow automation (LangGraph,
CrewAI, AutoGen, durable-workflow engines), not memory systems. The
differentiator is not retrieval quality but that **context is a
first-class, typed, validated, deterministically-routed substrate** — which
is what lets the automation be production-grade (durable, observable,
recoverable) rather than demo-grade.

OKF is also a *strong* RAG substrate, not merely a compatible one:
frontmatter gives metadata filters (`type`, `tags`, `result_kind`,
`derived_from`) and cross-links give graph expansion, so retrieval can be
**hybrid** (semantic + structured + graph), which beats blob-similarity.

The runtime is **self-applicable**: improving the context (curation) and
tuning the transforms (optimization) are themselves processes it can run,
given the right agents. "Learning" is therefore not a separate capability —
it is the runtime pointed at itself, with all variability confined to
gated, auditable meta-runs. Work runs stay deterministic; the system gets
better by accumulating inspectable context, not by drifting behavior.

## Authoritative design (source of truth — read these, don't duplicate)

- `okf-memory/docs/OKF-MEMORY-PROFILE.md` — what a context artifact is
- `okf-memory/docs/VALIDATOR-SPEC.md` — the deterministic Tier-1 gate
- `okf-memory/docs/GATE.md` — how the gate/producer wire into a loop
- `okf-memory/docs/ARTIFACT-TYPES.md` — the concept vocabulary
- `orchestrator/result-classification-contract-alpha.md` — two planes,
  result-as-two-streams, `result_kind`, the artifact-vs-knowledge test
- `orchestrator/agent-registry-json-schema.md` — agents carry behavior only (no `result_kind`; the task declares it)

## Invariants (guardrails — every change must preserve these)

1. **The runtime is the queue.** New runtime work lands in `runtime-queue/`.
   The `orchestrator/` is the validated lab/reference, not the runtime.
2. **Agents are stateless w.r.t. context.** An agent is
   `(prompt-with-context, inputs) -> (outputs, result)`. Only the
   orchestration layer reads/writes the OKF store. Agents never touch it.
3. **All OKF format logic stays in `okf-memory/` (Node)** and is imported by
   the runtime. No reimplementation, no subprocess inside the Node runtime.
4. **`result_kind` is declared on the task, never inferred. No multi-behavior
   agents** — an agent is a single behavior-defined transform; routing
   (`result_kind`) lives on the task, not the agent (it is goal-relative).
5. **Two planes stay separate.** Outcome (the artifact) flows via task
   `outputs`; context (knowledge about artifacts) flows to the OKF store.
   They meet only at routing keys, never by merging graphs.
6. **Read is best-effort; gate is deterministic.** Retrieval must never
   block a run; the gate is Tier-1, model-free.
7. **Parity when memory is off.** With memory disabled, runs are
   byte-for-byte identical to today.
8. **Produce only for `result_kind: context`.** Outcome results never enter
   the OKF store.
9. **Learning is context, not behavior.** The system improves only by
   accumulating *inspectable* OKF context, never by adapting transform
   behavior at runtime. Work runs are deterministic and repeatable; better
   context — not changed behavior — is the source of improvement.
10. **Meta-processes are processes.** Context curation and definition tuning
    are automated as ordinary process graphs + agents on this same runtime,
    not separate subsystems. Their variability (LLM judgment) is quarantined
    to discrete, **gated** meta-runs that emit *frozen* artifacts (curated
    context, new agent definitions); live work runs never adapt mid-flight.

## Status

### Done (committed)

- [x] OKF substrate: profile, Tier-1 validator, `MemoryGate`,
      `produceConcept`, retrieval, CLI — `okf-memory/` (`87e9981`, `0c0c296`)
- [x] Reference bundle producer + sample bundle (`de808f9`)
- [x] **Read path in the runtime**: `makeMemoryPrompt` → `AgentWorker.onPrompt`
      injects relevant OKF context at prompt construction; `onPrompt` may be
      async (`d91e20f`)
- [x] Classification model: `result_kind` schema + contract; registry
      decomposed into single-purpose transforms (`3aaeeb2`)
- [x] Reference integration in the **lab** (orchestrator): produce + gate
      hooks in `execution_pass` (`d02a37b`, `de808f9`) — proves the
      mechanism; not the runtime

### Retrieval — RAG over OKF (parallel track, non-blocking)

- [ ] Replace the placeholder token-overlap selector (`selectConcepts`) with
      **hybrid RAG over OKF**: semantic similarity on bodies + frontmatter
      metadata filters (`type`, `tags`, `result_kind`, `derived_from`) +
      link-graph expansion. The current selector is a placeholder, not the
      design position; RAG is the intended retrieval mechanism.
      *Done when:* retrieval ranks semantically under metadata/graph
      constraints — OKF's structure is exploited, not just its text.
      *Note:* independent of the write loop (Phases 1–4); can proceed anytime.

### Phase 1 — give the queue the model the design assumes (prerequisite)

The queue currently has no agent association, no `result_kind` awareness,
and no structured result. These are prerequisites for write/gate.

- [ ] **Per-task agent association** in `AgentProject`/dispatch — a task
      carries its agent and, independently, its own `result_kind` (the agent
      contributes behavior only; `result_kind` is task-owned and goal-relative).
      *Done when:* a task resolves to a registry agent and the task's
      `result_kind` is available at dispatch. *Anchor:* agent-registry schema.
- [ ] **Structured result** from `AgentWorker` — beyond DONE/FAIL/ERROR,
      carry the result payload (incl. the context delta for context agents).
      *Done when:* a context-kind task returns a payload the orchestration
      layer can turn into a concept. *Anchor:* result-classification contract
      ("Response-contract extension").

### Phase 2 — write path: produce (context delta → store)

- [ ] **Produce at the `AgentVizor` seam** — on a result, if the task's
      `result_kind` is `context`, build a concept spec and call
      `produceConcept` into the run bundle. Import from `okf-memory`.
      *Done when:* a context-producing task writes an OKF concept to the run
      bundle; outcome tasks write nothing to the store. *Invariant:* 2, 3, 8.

### Phase 3 — routing / re-entry (prerequisite for gate reroute)

- [ ] **Status-driven routing in `AgentVizor`** — replace linear
      push-and-advance with the ability to not-advance / re-enter / route on
      a result key. *Anchor:* the orchestrator's transition model
      (`alpha-project-graph-ir.md`) is the proven reference to port.
      *Done when:* a result can send the run back to a prior task or pause.

### Phase 4 — gate the context delta

- [ ] **Gate before commit/advance** — run the Tier-1 validator on the
      context delta; on failure, route via Phase 3 instead of advancing.
      Import `MemoryGate` from `okf-memory`.
      *Done when:* malformed context is blocked deterministically and the run
      reroutes. *Invariant:* 6.

### Phase 5 — memory policy as a curation process (in-model, design pending)

Memory policy is **not a separate subsystem** — it is a **curation process**
the runtime runs on itself: a project graph + curation agents that operate
on the OKF store as their work artifacts (the store is the subject — same
level-relativity as any process; the invariant holds because the
orchestration layer still mediates all store access).

- [ ] Define the curation process: dedup-before-create, supersession,
      eviction, orphan pruning, scoping (what each task sees). Compose
      deterministic tools (`DUP001`/`ORPH001` already exist) with curator
      agents; gate and approve like any run; judgment parts route to Tier-2.
      *Status:* in-model (a process to define), not greenfield. Needs a
      design pass for the process graph; do not run unattended before it is
      gated.

## Deferred (explicitly out of scope for now)

- **Tier-2** — truth / usefulness / contradiction of remembered knowledge.
  Routed to the orchestrator's adversarial-review gate, not this module.
- **General producer** — deriving provenance from graph artifact edges and
  handling patch-style outputs (the current producer uses per-task mappings).

## Known gaps / debts

- The producer + gate currently live only in the **lab** (orchestrator).
  Phases 2–4 are about earning them in the **runtime**; the lab versions are
  reference, not reusable Python-in-the-queue.
- Retrieval is currently a placeholder token-overlap selector returning a
  summary list. Intended path is hybrid RAG over OKF (see "Retrieval" above)
  — not a limitation of the approach, an unbuilt layer with an advantaged
  answer.
- Push: remote is `git@github.com:`, not the CTG `git@github-ctg:` SSH alias
  the practices prefer — resolve before pushing.

## Open questions

- How does hybrid RAG retrieval combine with the task's declared `inputs`
  — inputs as precise, intentional context plus RAG for associative recall?
- Where does the run bundle live relative to `workspace_path` — co-located,
  or a separate context store?
- Is context per-run, or persistent across runs (and if persistent, when
  does Phase 5 policy gate accumulation)?
