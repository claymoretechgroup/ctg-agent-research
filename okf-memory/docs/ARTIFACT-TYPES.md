# OKF Memory — Artifact Type Vocabulary

OKF's `type` field is intentionally open: producers pick any string, and
consumers must tolerate unknown values. This profile uses that openness in
the other direction — to **declare a closed set of artifact types** the
orchestrator produces, so that each type can carry a known set of required
fields and provenance links.

This is the catalog of those types. The machine-readable version lives in
the profile (`OKF-MEMORY-PROFILE.md`, the `types` registry) and in
`src/OkfMemoryValidator.js` (`MEMORY_PROFILE`).

## Durable knowledge vs. resource vs. runtime state

Not everything the execution graph routes is a memory concept. Split the
orchestrator's artifacts three ways:

- **Durable knowledge** → an OKF concept *is* the artifact (`Project
  Brief`, `Design Doc`, `Specification`, `Test Plan`, `Review`,
  `Outcome`).
- **Produced asset** → an OKF concept sits *over* the artifact and points
  at it with `resource:` (`Code Module`, `Reference`). The bytes live in
  the workspace/repo; the concept is the knowledge about them.
- **Ephemeral execution output** → *not* a memory concept. `test_results`,
  the current execution pointer, retry counters, review history live in
  runtime state (SQLite), never in the bundle.

## The types

| `type` | Maps to artifact ref | Required keys (beyond OKF `type`) | Typical links |
|--------|----------------------|-----------------------------------|---------------|
| `Project Brief` | `project.description` | — (root concept) | linked *to* by everything downstream |
| `Design Doc` | `design_generic`, `design_language` | `derived_from` | → brief or upstream design |
| `Specification` | (spec artifacts) | `derived_from` | → design |
| `Test Plan` | `tests` | `derived_from` | → spec / design |
| `Code Module` | `implementation` | `derived_from`, `resource` | → spec; `resource` → repo path |
| `Review` | `review_feedback` | `targets` | → the concept it reviews |
| `Outcome` | terminal realized result | `derived_from` | → the chain that produced it |
| `Reference` | external material mirrored as a concept | `resource` | cited *by* other concepts |

### `Project Brief`
The root of a process instance — the intent/context the chain derives
from. It is the one type that legitimately has no `derived_from`, so the
validator treats it (and any `rootAllowed` type) as a reachability entry
point and does not flag it as an orphan.

### `Design Doc` / `Specification` / `Test Plan`
The staged refinement chain. Each must declare what it was derived from,
which (a) makes provenance explicit and checkable, and (b) lets the graph
viewer render the actual derivation DAG. Freshness checking uses these
links: a design newer than the spec that claims to derive from it is
flagged stale.

### `Code Module`
The first type that is *knowledge over a resource* rather than knowledge
that is the artifact. `resource:` points at the produced source
(repo path or URL); the body holds the curated knowledge about it.
Requires both `derived_from` (the spec it satisfies) and `resource`.

### `Review`
A first-class, durable verdict. Requires `targets` (the concept under
review) and should carry `verdict:` using the **same vocabulary as the
execution graph's transition keys** (`approved`, `changes_requested`, …).
This is the seam where the two graphs meet without merging: the runtime
reads the verdict to route; the bundle keeps the verdict as history.

### `Outcome`
The realized result of a completed chain — distinct from any single
step's output. In the deeper model
(`intent → specification → execution → outcome`) this is the final node.
Requires `derived_from` pointing back into the chain that produced it.

### `Reference`
External material (docs, standards, prior art) mirrored into the bundle as
a first-class concept so citations resolve in-bundle. Requires `resource:`
(the canonical external URI). Referenced by other concepts' `# Citations`.

## Extension keys

These producer-defined frontmatter keys carry the profile's semantics.
They are ordinary OKF extension keys — any OKF consumer ignores them; this
profile's validator enforces them.

| Key | Meaning | Validated as |
|-----|---------|--------------|
| `derived_from` | concept id(s) this was produced from | must resolve in-bundle |
| `targets` | concept id(s) a `Review` is about | must resolve in-bundle |
| `superseded_by` | concept id that replaces this one | must resolve in-bundle; marks this retired |
| `deprecated` | `true` if intentionally retired | suppresses duplicate/orphan findings |
| `produced_by` | the task node id that emitted this artifact | informational (carried into `derived`) |
| `run_id` | the run that produced this artifact | informational |
| `verdict` | a `Review`'s decision, sharing transition-key vocabulary | informational |

Reference-bearing keys (`derived_from`, `targets`, `superseded_by`) accept
either a single concept id or a YAML list, written as bundle-relative
paths (`/designs/x.md`) or bare concept ids (`designs/x`).
