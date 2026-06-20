# Memory Gate — integration contract

How the Tier-1 validator wires into the orchestrator's execution loop as a
**gate**: a deterministic check that runs *after a task writes its artifact
output* and *before the task's transition fires*.

## Why a gate, and where it sits

The execution loop advances by reading a task's result status and looking
up the next task in its transition table
(`completed -> next`, `needs_more_info -> WAIT`, …). Without a gate, a task
can report `completed` while having written malformed or
provenance-broken memory, and the run advances anyway. The gate closes
that hole *deterministically* — no model required.

```
task runs ──▶ writes artifact(s) ──▶ [MEMORY GATE] ──▶ transition fires
                                          │
                          valid? ─ yes ─▶ proposed status flows ('completed')
                                  └ no ──▶ status overridden to onFailKey
                                          ('needs_more_info' by default)
```

This is the same shape as the orchestrator's adversarial-review gate, one
layer down and fully deterministic. It is **Tier 1 only**: it asserts the
memory is *well-formed*, never that it is *correct* (that remains the
review gate's job — see `OKF-MEMORY-PROFILE.md` §2).

## The status-override contract

The gate maps a validation failure onto the execution graph's own
transition vocabulary, so the loop needs no new concepts:

| Gate outcome | Effect on proposed status | Result |
|--------------|---------------------------|--------|
| valid | unchanged | the task's real status (e.g. `completed`) flows |
| invalid, proposed status advances | overridden to `onFailKey` | routes to remediation (e.g. back to the producing task, or `WAIT`) |
| invalid, proposed status already failing | unchanged | no double-penalty |

`onFailKey` defaults to `needs_more_info` (which the reference graph routes
to `WAIT` or back to the producing task). Set it to match the graph being
run — e.g. `error` for the review task, whose `error` edge loops back to
`implement_client`.

## Two integration paths

### A. Node runtime (`runtime-queue`)

Use `MemoryGate` directly. After the worker reports a result and the
bundle is written, gate the status before the vizor advances:

```js
import { MemoryGate } from '../../okf-memory/src/index.js';

const gate = MemoryGate.init({ onFailKey: 'needs_more_info' });
const { status, gated, report } = await gate.gate({
    status: workerResult.status,   // proposed transition key
    bundleDir: project.workspaceDir, // or a dedicated bundle dir
});
// advance the run using `status`; attach `report` to runtime state for observability.
```

### B. Python execution pass (`orchestrator/execution_pass.py`)

Keep the validator in Node (per the project's language split) and invoke
it across the pluggable execution boundary as a subprocess:

```python
proc = subprocess.run(
    ["node", "okf-memory/src/cli.js", "validate", bundle_dir, "--json"],
    capture_output=True, text=True,
)
gate_passed = proc.returncode == 0           # 0 = conformant, 1 = errors
report = json.loads(proc.stdout)
status = proposed_status if gate_passed else "needs_more_info"
```

The CLI's exit code *is* the gate decision; `--json` carries the full
report for logging into runtime state.

## Live mode: producing the run's own memory

Gating an existing bundle proves the mechanism, but the point is to gate a
run's **own** output. The live producer closes that loop: after each task
runs, it synthesizes an OKF concept for that task into the run bundle, then
the gate validates the bundle that now includes it.

A task opts in by carrying an `okf` block in the project graph (an ordinary
extension the execution loop ignores except via the producer):

```json
{
  "id": "write_design",
  "transitions": { "completed": "review", "needs_more_info": "WAIT" },
  "okf": {
    "concept_id": "designs/api.generic",
    "type": "Design Doc",
    "derived_from": ["briefs/api"],
    "body_from": "ctg-api-client.design.md"
  }
}
```

The producer maps that block plus the live run result into a concept:
`description` comes from the task's real summary, `body` from the named
workspace file (`body_from`) or the summary, `timestamp` from a monotonic
clock so provenance freshness holds, and `verdict` (for `Review` types)
defaults to the task's status — reusing the transition vocabulary.

Order in the loop is **produce → gate → transition**, so a task that writes
broken provenance into its own concept is caught before it can advance. The
producer fails open (a producing error is recorded, never crashes the run);
tasks without an `okf` block produce nothing.

```
node src/cli.js produce <bundleDir> <specJsonPath | ->   # one concept
```

In Python, `memory_producer.py` builds the spec and shells out to that CLI;
`execution_pass.py --memory-bundle DIR` wires producer + gate over the same
DIR (vs `--memory-gate-bundle DIR` for gate-only against an existing bundle).

### Remaining gap

The producer is driven by per-task `okf` mappings and `body_from` files. A
fully general producer (derive provenance from the graph's artifact edges,
handle patch-style outputs) is still open — this is the first cut that makes
a run validate its own output live.

## Observability

Whatever path is used, the `report` (its `errors`, `warnings`, and
`derived` provenance edges) should be written into runtime state alongside
the transition, so a gated run is inspectable after the fact — consistent
with the project's "every run returns a structured, logged result"
principle.

## What the gate does not do

- It does not judge truth/usefulness (Tier 2 → review gate).
- It does not write memory; it only validates what a task already wrote.
- It does not decide *where* a failure routes beyond emitting `onFailKey`;
  the transition table owns routing.
