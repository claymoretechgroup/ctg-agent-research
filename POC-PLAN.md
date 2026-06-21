# OKF Memory PoC — Implementation Plan

Proves the thesis **on the runtime (the queue)**: deterministic process
automation with OKF as a first-class context substrate — read, write, gate —
with agents as typed transforms. The orchestrator already proved the
execution + produce + gate *model* in the lab; this proves the *whole loop on
the intended runtime*, driving a **real CTG code-gen process**.

Anchored to: `OKF-MEMORY-ROADMAP.md`,
`orchestrator/result-classification-contract-alpha.md`,
`okf-memory/docs/{OKF-MEMORY-PROFILE,VALIDATOR-SPEC,GATE,ARTIFACT-TYPES}.md`,
`orchestrator/agent-registry-json-schema.md`,
`poc/ctg-js-test.design-doc.md` (the Stage-1 seed),
and the CTG pipeline in `ctg-spec-ops/`.

## 0. The decisions this plan encodes

- **Domain:** code generation (objective ground truth via tests — trustworthy
  findings, no comparison corpus needed). Not proposals.
- **Process:** mirror the real CTG pipeline, **Stages 1–4** (Design → Spec →
  Tests → Implementation), each arrow a **review gate**. Docs (Stage 5) and
  Ship (Stage 6) are out of scope.
- **Target:** the **whole `ctg-js-test` framework** (8 classes), so output can
  be compared against the existing module.
- **Chain:** **full** — regenerate Spec → Tests → Implementation from the
  given design doc; compare each stage to the existing artifact. Maximizes
  cross-stage context flow (the payoff).
- **Gates:** **conditional** (review passes → advance; findings → revise).
  This pulls **conditional routing (Phase 3) into PoC scope.**
- **Seed:** `poc/ctg-js-test.design-doc.md` — v2.2 semantics in guide
  structure, written **code-wins** so it describes the framework as it exists.
- **Comparison criterion:** **behavioral** — regenerated implementation must
  pass the **existing** `ctg-js-test` test suite. The existing `src/` is a
  reference for inspection, not a byte-match bar.

## 1. Success criteria (definition of done)

1. Runs **end-to-end on `runtime-queue/`** (not the orchestrator).
2. Mirrors CTG **Stages 1–4** with **conditional** review gates (pass →
   advance; findings → revise the prior stage).
3. Each **task** declares its `result_kind` and resolves to a single-behavior
   agent (agents carry behavior only; routing lives on the task).
4. **Cross-stage context**: a downstream stage (e.g. `implement`) reads
   context produced upstream (spec + earlier review feedback) via retrieval —
   verifiably present in its prompt.
5. Each **review** produces a **gated** OKF context concept; **outcome**
   artifacts (tests, code) flow via the workspace and **never** enter the OKF
   bundle.
6. **Behavioral correctness**: the regenerated implementation **passes the
   existing `ctg-js-test` test suite** (the objective oracle).
7. **Deterministic & auditable** orchestration (structured results, run log,
   inspectable bundle); **parity** when memory is disabled.

Two validation tiers (see §6): the **loop** is proven deterministically with
mock runners (criteria 1–5, 7); **efficacy** (criterion 6) is demonstrated
with real coding agents judged by the existing tests.

## 1a. What the PoC claims (and defers) — the bars

This PoC clears two bars and defers a third. Keeping them separate prevents
over-reading an operational success as a thesis win.

- **Bar 1 — the process is operational** (primary). The loop runs end-to-end
  on the queue, mirrors CTG Stages 1–4 with conditional gates, and produces a
  regenerated implementation that **passes the existing `ctg-js-test` tests**.
  Validates the *machinery* — not yet that memory helps. (Criteria 1–7.)
- **Bar 1.5 — feedback context is load-bearing** (in-scope ablation). Feedback
  is the one context class generated *at runtime* (by the review gates), so it
  is genuinely testable here even though design/spec are pre-specified. Ablate
  the revise step's access to retrieved review feedback — *with* it vs
  *without* it — and measure whether a **review-found** issue (the kind tests
  miss, e.g. the reference run's `maxResponseBytes` safety finding) gets fixed.
  This is the first real evidence that OKF context earns its place, on the
  context class that matters most.
- **Bar 2 — OKF earns its place broadly** (deferred). Cross-run accumulation
  and reuse, on a use case chosen to *stress* memory (ambiguity, long
  dependency chains, multi-project context). Needs a different target — not
  this PoC.

Honest boundary: a passing `ctg-js-test` proves **Bar 1** (the process works).
Only **Bar 1.5** begins to show OKF *helps*, and only for within-run feedback.
`ctg-js-test` is well-specified, so design/spec context is weakly exercised —
feedback context is where the value shows up here.

## 2. The process — CTG Stages 1–4 over `ctg-js-test`

Design doc is the **given seed**; the pipeline regenerates the rest.

| Stage | Agent · task `result_kind` | Reads (incl. retrieved context) | Writes |
|-------|----------------------|--------------------------------|--------|
| 1 Design | *(given:* `poc/ctg-js-test.design-doc.md`*)* | — | seed |
| 2 Spec | `js-spec` (context) | design | spec (context concept) |
| — review | `review-spec` (context) | spec | feedback (context) |
| 3 Tests | `js-tests` (outcome) | spec + design | test files (workspace) |
| — review | `review-tests` (context) | tests | feedback (context) |
| 4 Implement | `js-impl` (outcome) | spec + tests + **all prior review feedback** | source (workspace) |
| — review | `review-implementation` (context) | source | feedback (context) |
| validate | *(tool step)* | source + existing tests | pass/fail signal |

- **Conditional gates:** a review with findings routes back to its stage
  (`review-implementation` findings → `implement`); clean → advance.
- **Cross-stage context** is the point: `implement` retrieves the spec and the
  spec/tests review feedback from the store — not just the previous output.
- **Agents** reuse the decomposed registry (`js-spec`/`js-tests`/`js-impl`,
  `code-reviewer`) plus reviewer agents per stage (`review-spec`,
  `review-tests`, `review-implementation`), all single-purpose. Wrap the
  existing `ctg-spec-ops` skills.

## 3. Comparison criterion (how "compare against the existing module" works)

- **Objective oracle:** regenerated `implement` output passes the **existing**
  `ctg-js-test` tests. Yes/no, no subjective judgment.
- **Regenerated tests** are themselves an evaluated *output* (coverage/shape
  vs the existing tests), not the oracle.
- **Existing `src/`** is for **inspecting** differences, not byte-matching —
  legitimate implementation variation is allowed.
- **Byproduct:** the PoC surfaces design-vs-code drift already documented in
  the seed doc (e.g. `sumDuration` reads a never-populated field; enforced
  `CHAIN_DEPTH_EXCEEDED`). A small audit benefit.

## 4. Component map (where each piece lives)

All OKF logic imported from `okf-memory/` (native Node, no subprocess).

| Concern | Component | Change |
|---------|-----------|--------|
| Agent definitions | `runtime-queue/src/AgentRegistry.js` *(new)* | load/resolve agent JSON (behavior only — no `result_kind`) |
| Task→agent + okf mapping | `runtime-queue/src/AgentProject.js` | tasks carry `agentId`, `result_kind`, `okf`, and transitions |
| Prompt + retrieval | `AgentWorker.js` + `memoryPrompt.js` | expose the task's `result_kind` + the agent; retrieval already wired |
| Structured result | `AgentWorker.js` | parse runner JSON → `{status, summary, …}` |
| Produce / gate / route | `runtime-queue/src/AgentVizor.js` | route by the task's `result_kind`; conditional re-entry |
| Store ops | `okf-memory` | `produceConcept`, `MemoryGate`, `retrieveFromBundle` |

## 5. Work breakdown (ordered; each item independently testable)

### WI-1 — Agent registry + task→agent association *(Phase 1a, new)*
Load agent defs (behavior only); `task({…, agentId, result_kind, okf, transitions})`; resolve agent at dispatch; expose the task's `result_kind` to worker + vizor.
**DoD:** task resolves to its agent and the task's `result_kind` is available in dispatch + result-handling. **Anchor:** registry schema; project-graph IR; invariant 4.

### WI-2 — Structured results from the worker *(Phase 1b, new)*
Result parser (default: first JSON object from stdout → `{status, summary, …}`; overridable via `onResult`); carry parsed result in the message payload.
**DoD:** a context task's result exposes a payload the vizor can turn into a concept; status still normalizes. **Anchor:** result-classification contract.

### WI-3 — Run bundle + retrieval *(reuse)*
Per-run `bundleDir`; wire `makeMemoryPrompt({ bundleDir })` as `onPrompt`.
**DoD:** a downstream stage's prompt provably contains upstream context. **Anchor:** roadmap "Retrieval"; invariants 2, and criterion 4.

### WI-4 — Produce context at the vizor seam *(Phase 2, port)*
On a task whose `result_kind` is `context` (success), build a concept spec from result + task `okf` and `produceConcept(bundleDir, spec)`; injected clock for deterministic timestamps. Outcome results write nothing to the store.
**DoD:** each review writes a context concept; outcome stages write none. **Anchor:** GATE.md; invariants 2, 8.

### WI-5 — Conditional routing / re-entry in the vizor *(Phase 3, new — now in scope)*
Replace linear push-and-advance with transition-driven routing: a result key selects the next task (advance, re-enter a prior stage, or stop). Port the orchestrator's transition model.
**DoD:** a `review-implementation` "findings" result routes back to `implement`; "clean" advances. **Anchor:** `orchestrator/alpha-project-graph-ir.md`; invariant 6.

### WI-6 — Gate the context, route on failure *(Phase 4, port)*
After producing a context concept, `MemoryGate.checkBundle(bundleDir)`; on failure, route via WI-5 (remediation/halt) and record the report.
**DoD:** malformed context blocks deterministically and reroutes; well-formed advances. **Anchor:** VALIDATOR-SPEC, GATE.md; invariant 6.

### WI-7 — Validate step + comparison harness *(new)*
A deterministic `validate` step that runs the **existing** `ctg-js-test` suite against the regenerated implementation and emits a pass/fail signal; harness records the result and diffs regenerated vs existing artifacts for inspection.
**DoD:** criterion 6 is measurable; per-stage diffs are produced. **Anchor:** §3.

### WI-8 — The pipeline + agents *(new, content)*
Define the Stage 2–4 project graph (with review gates + transitions + `okf` blocks) over the design-doc seed; add the reviewer agents (`review-spec`, `review-tests`, `review-implementation`) wrapping the `ctg-spec-ops` skills.
**DoD:** the graph runs the full chain with correct `result_kind`s and conditional gates. **Anchor:** artifact-types; result-classification contract; `ctg-spec-ops`.

### WI-9 — Two-tier validation *(new)*
(a) **Deterministic loop proof** — mock runners with canned structured results; assert criteria 1–5, 7 (incl. parity and gate-reroute). (b) **Efficacy run** — real coding agents; assert criterion 6 (passes existing tests). (c) **Feedback ablation (Bar 1.5)** — run the revise step *with* vs *without* the retrieved review feedback on a review-found issue (seed a `maxResponseBytes`-style finding that the tests do not catch); measure whether the issue gets fixed.
**DoD:** (a) green deterministically; (b) produces a real, test-passing implementation; (c) the issue is fixed with feedback and not without — first evidence for Bar 1.5. **Anchor:** §1, §1a, §6.

### WI-10 — Scale-up *(sequencing, not new capability)*
Bring the harness up on **one component** end-to-end first (e.g. `CTGTestError`), then run all 8 classes.
**DoD:** full-framework regeneration completes and is compared. **Anchor:** §0 (whole framework).

## 6. Testing & determinism strategy

- **Two tiers.** Orchestration is deterministic (mock runners, injected clock,
  prompt capture, fixed registry); agent *outputs* in the efficacy tier are
  not — judged by the existing tests, not byte-reproducibility.
- **Mock runners** (à la `tests/helpers/*RunnerCli.js`) for the loop proof.
- **Parity test:** producer/gate/retrieval disabled → orchestration unchanged.
- **Existing tests as oracle** for the efficacy tier (criterion 6).

## 7. Faithfulness map (guards against drift)

- Runtime = the queue (all WIs in `runtime-queue/`) — invariant 1.
- Agents stateless re: context; only the vizor touches the store (WI-4/6) — invariant 2.
- All OKF logic imported from `okf-memory` — invariant 3.
- `result_kind` declared on the task + single-behavior agents (WI-1/8) — invariant 4.
- Outcome via workspace, context via store (WI-4) — invariants 5, 8.
- Deterministic + gated (WI-6/9) — invariant 6.
- Mirrors the real CTG pipeline (WI-8) — the "true to process" requirement.

## 8. Assumptions & risks (explicit)

- **A1:** runner emits a parseable structured result. *Mitigation:* WI-2
  parser + `onResult`; mocks in the loop tier.
- **A2:** owner-approval gates — CTG requires owner approval at each gate; the
  PoC **auto-advances on a clean review** for the automated run. *Revisit* if
  an explicit approval checkpoint is wanted (the orchestrator has the pattern).
- **A3:** the design seed accurately describes the existing module (it was
  written code-wins and spot-verified). Residual design-vs-code gaps are
  documented inline and surfaced by the PoC, not hidden.
- **A4:** one run bundle per run is the right granularity. *Revisit* with
  cross-run persistence (post-PoC; ties to memory policy).
- **R1:** the vizor accreting registry/produce/gate/routing could bloat it —
  keep store ops + routing in injected collaborators, not inline.
- **R2:** scope is larger than a minimal slice (whole framework, full chain,
  conditional gates) — deliberately, for confidence in findings. WI-10's
  one-component-first bring-up contains this.

## 9. Out of scope (deferred — not needed to prove the thesis)

CTG Stage 5 (Docs) and Stage 6 (Ship); the curation meta-process (Phase 5);
optimization; hybrid RAG retrieval; cross-run persistence; multi-agent
parallelism; **broad OKF-value evaluation (Bar 2 — cross-run accumulation /
reuse on a memory-stressing use case)**. (Conditional routing and the
within-run feedback ablation (Bar 1.5) are **in** scope — WI-5, WI-9c.)

## 10. Sequence

WI-1 → WI-2 → WI-3 → WI-4 → WI-5 → WI-6 → WI-7 → WI-8 → WI-9, then WI-10
(one component end-to-end, then all eight). WI-3 reuses existing retrieval;
WI-4/6 port proven lab logic; WI-1/2/5 are the genuinely new runtime work.
