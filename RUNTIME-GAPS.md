# Runtime Operation — Open Gaps (discuss first, next session)

Flagged from walking the runtime through a single run. **Resolve the modeling
gaps (A–C) before building**, since they change the task model and the produce
logic. D–H are mostly port/build (the lab already solved most). Ordered by
priority.

## The runtime loop (reference)

0. **Bootstrap** — create per-instance `workspaceDir`; seed initial context into
   `.okf/`; load registry; init runtime state (entry task).
1. **Pick task** — resolve `current_task_id` from the graph.
2. **Resolve agent** — task → agent via registry (assignment).
3. **Build prompt** — retrieve relevant `.okf/` context, prepend to the agent prompt.
4. **Dispatch** — run agent in `workspaceDir`; it reads the workspace, writes
   outcome files if outcome work, returns a structured result.
5. **Parse + validate result** — `{status, summary, …}` vs the response contract.
6. **Produce** — if context, synthesize a concept (+ derived provenance + attempt) into `.okf/`.
7. **Gate** — `MemoryGate.checkBundle(.okf/)`; reroute/halt on failure.
8. **Record + persist** — append history/run-log; persist runtime state.
9. **Transition** — `transitions[status]` → next / END / WAIT; bump attempt on re-entry; loop.

## A. Status vs result_kind — two task outputs, only one formalized  *(modeling)*

A task emits **two** things: a **status** (the verdict → drives the *transition* /
control flow) and a **data product** (`result_kind` → context to the store /
outcome to the workspace). We formalized `result_kind` but never made **status**
a first-class task output, though transitions depend on it. They are orthogonal
and both required. Decide: formalize status explicitly (likely reusing the lab's
allowed-statuses/transition keys). B and C fall out of this.

## B. `result_kind` doesn't cover a pure verification task  *(modeling)*

A `validate` / `run-tests` task produces neither a stored concept nor a
workspace deliverable — only a **status** to route on. Under
`result_kind ∈ {context, outcome}` it has no home. Options:
- (a) add a third kind `none`/`control` (status only, no data product), or
- (b) treat it as **context** — "did it pass / why it failed" is *descriptive
  knowledge of the artifact*, fits the artifact-vs-knowledge test, and lets
  failure detail flow to `revise` like review feedback.

**Lean: (b)**, but it's a real decision.

## C. Produce must fire on any verdict, not just success  *(modeling)*

We had "produce context on a `result_kind: context` **success**." Backwards: a
review's **`error`** verdict (issues found) carries the *most valuable* context —
it's the Bar-1.5 signal. Produce must run whenever there's a context delta,
**regardless of status**, or the feedback that drives the revise loop is never
stored. Fix the produce condition to "context delta present," not "status ok."

## D. Run bootstrap & seeding  *(build)*

No "start a run" step yet: create `workspaceDir`, seed the initial design-doc
concept into `.okf/`, set the entry task. Define it.

## E. Persistence & recovery  *(build — thesis-critical)*

`runtime-queue` has no persistence. The durability/recovery thesis needs
runtime state persisted per step and interrupted-run recovery (the lab does
this via `recover_orphaned_active_run`). Port it.

## F. Human approval gates (WAIT / resume)  *(build)*

CTG requires owner approval at each gate. The runtime can `stop()` but has no
pause-for-human → resume model. The PoC auto-advances (assumption A2); the real
process doesn't. Define WAIT + resume.

## G. Failure taxonomy  *(build)*

Dispatcher timeout, runner crash, invalid result, missing transition, gate
failure — each needs a defined routing. The lab has this; the queue doesn't.

## H. Attempt tracking & terminal outcome  *(build)*

Where the attempt counter lives (for `.okf` re-entry versioning), and whether a
final `Outcome` concept is recorded at END to close the provenance chain.

## Also: assignment resolution

The queue doesn't resolve task → agent yet (WI-1). Carry the lab's assignment
boundary (assigned / unassigned / conflict; refuse to guess).

## Deferred (consciously)

Concurrency / parallel branches (queue is sequential today); cross-run context
reuse (ties to Bar 2 and memory policy).
