# okf-memory

The **durable knowledge layer** for the agent orchestrator — the third
concern the orchestrator left explicitly open.

The orchestrator already specifies two layers:

- **Planning IR** (`orchestrator/alpha-project-graph-ir.md`) — a typed,
  deterministic execution graph: tasks as nodes, transitions as
  status-keyed edges. This routes work.
- **Runtime state** (SQLite, see `FINDINGS.md`) — the live execution
  truth: current pointer, retry counters, run history. This is ephemeral
  per-run.

Neither captures the **accumulated, cross-run, model-readable knowledge**
the agents produce and consume: design docs, specs, review verdicts, and
the realized outcomes — plus the provenance links between them. The
execution graph refers to these only as opaque handles
(`artifact:design_generic`). This module is what those handles point at.

It adopts the [Open Knowledge Format (OKF)](https://github.com/GoogleCloudPlatform/knowledge-catalog)
as the storage substrate and adds a **profile** that narrows OKF's
deliberately-permissive base into a contract strict enough to validate
automatically.

## Why OKF, and why a profile on top

OKF is a vendor-neutral format: a directory of markdown files with YAML
frontmatter, cross-linked into a graph. It is intentionally permissive —
arbitrary `type` values, optional fields, tolerated broken links. That
permissiveness is correct for an exchange format and wrong for a memory
substrate an orchestrator depends on.

So we keep OKF as the base (anything we write is still valid OKF and
readable by any OKF consumer, including the bundled graph viewer) and
layer a **profile** that:

1. **Closes the type vocabulary** — declares the exact artifact types the
   orchestrator produces (`Project Brief`, `Design Doc`, `Specification`,
   `Test Plan`, `Code Module`, `Review`, `Outcome`, `Reference`). See
   [`docs/ARTIFACT-TYPES.md`](docs/ARTIFACT-TYPES.md).
2. **Promotes tolerated conditions to checks** — broken provenance links,
   missing required keys, stale timestamps, duplicate resources. OKF
   tolerates these; for memory-in-automation they are defects. See
   [`docs/OKF-MEMORY-PROFILE.md`](docs/OKF-MEMORY-PROFILE.md).

The payoff for *self-grading*: because the profile is written down and the
validator is deterministic, you are no longer both the author and the
examiner of a bespoke format. Conformance is an external, CI-runnable
rubric.

## The two tiers

| Tier | Question | Determinism | Status |
|------|----------|-------------|--------|
| **Tier 1** | Is the memory *well-formed and coherent*? | Deterministic, model-free | **Implemented here** |
| **Tier 2** | Is the memory *true / useful / non-contradictory*? | Requires an LLM-judge or human | **Deferred** — routes to the orchestrator's existing adversarial-review gate |

Tier 1 is the precondition. Tier 2 is judgment, and is intentionally not
attempted in this module — conformance to OKF + this profile means the
memory is *well-formed*, never that it is *good*.

## Layout

```
okf-memory/
├── docs/
│   ├── ARTIFACT-TYPES.md       # closed type vocabulary + mapping to artifact refs
│   ├── OKF-MEMORY-PROFILE.md   # the profile: OKF base + narrowing contract
│   ├── VALIDATOR-SPEC.md       # Tier-1 check catalog, codes, report shape
│   └── GATE.md                 # how the validator wires in as an execution-loop gate
├── src/
│   ├── frontmatter.js          # minimal YAML-frontmatter parser (zero deps)
│   ├── loadBundle.js           # read a bundle directory into concept records
│   ├── render.js               # render a concept (frontmatter + body) to markdown
│   ├── produce.js              # write a single concept into a bundle (live producer)
│   ├── OkfMemoryValidator.js   # the Tier-1 validator
│   ├── MemoryGate.js           # gate wrapper: validate then map failure to a transition key
│   ├── cli.js                  # `validate` and `produce` — subprocess seam for any loop
│   └── index.js                # public exports
├── scripts/
│   └── bundleFromReferenceRun.js  # OKF producer: a captured run -> a conformant bundle
├── bundles/
│   └── ctg-api-client/         # a real bundle generated from orchestrator/reference-run
└── tests/
    ├── frontmatter.test.js
    ├── validator.test.js
    └── gate.test.js
```

## Use

Validate a bundle in code:

```js
import { OkfMemoryValidator, loadBundle } from './src/index.js';

const concepts = await loadBundle('./bundles/ctg-api-client');
const report = OkfMemoryValidator.init().validate(concepts);
if (!report.valid) { console.error(report.errors); }
```

Gate a task's status before its transition fires (see `docs/GATE.md`):

```js
import { MemoryGate } from './src/index.js';

const { status, gated, report } = await MemoryGate.init().gate({
    status: proposedStatus,        // the transition key the task reported
    bundleDir: './bundles/ctg-api-client',
});
// `status` is overridden to the failure key if the bundle is invalid.
```

Produce a concept into a bundle (the live producer; see `docs/GATE.md`):

```js
import { produceConcept } from './src/index.js';

await produceConcept('./bundles/run-123', {
    conceptId: 'designs/api.generic',
    type: 'Design Doc',
    derivedFrom: ['briefs/api'],
    description: taskSummary,
    timestamp: isoNow,
    body: taskSummary,            // or bodyFile: '/abs/path/to/artifact.md'
});
```

From a shell or another language (the subprocess seam):

```
node src/cli.js validate ./bundles/ctg-api-client      # exit 0 = conformant, 1 = errors
node src/cli.js produce ./bundles/run-123 spec.json     # write one concept (or '-' for stdin)
npm run build:reference-bundle                          # regenerate the sample bundle
npm test
```

In the orchestrator, `execution_pass.py --memory-bundle DIR` runs the live
loop: produce each task's concept into `DIR`, then gate that own output.
