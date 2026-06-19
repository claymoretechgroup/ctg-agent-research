# OKF Memory Profile — v1 (Draft)

A **profile** of the Open Knowledge Format (OKF) v0.1 for agent
memory/artifact bundles consumed by the orchestrator.

A profile does not change OKF. Every bundle conforming to this profile is
still a conformant OKF bundle, readable by any OKF consumer (including the
graph viewer). The profile only **adds** producer obligations and
**promotes** some of OKF's tolerated conditions into validation failures —
which OKF permits, since OKF consumers are required to tolerate exactly the
extra keys and stricter behavior a profile introduces.

- Profile id: `okf-memory.profile.v1`
- Targets: OKF `0.1`

## 1. Why narrow OKF

OKF is permissive by design (its §9 conformance requires only parseable
frontmatter and a non-empty `type`; it mandates tolerance of unknown
types, missing fields, and broken links). That is correct for a portable
exchange format. It is insufficient for memory an orchestrator depends on,
where a dangling provenance link or a missing `targets` on a review is a
real defect, not a tolerated soft condition.

This profile is the contract that makes the difference checkable —
deterministically, in CI, independent of model.

## 2. Conformance levels

A bundle is:

- **OKF-conformant** if it satisfies OKF v0.1 §9 (base requirement).
- **Profile-conformant (Tier 1)** if it is OKF-conformant *and* produces
  zero Tier-1 **errors** from the validator in `VALIDATOR-SPEC.md`.
  Tier-1 **warnings** do not break conformance but should be triaged.
- **Tier-2 reviewed** if, in addition, it has passed the orchestrator's
  adversarial-review gate for truth/usefulness/non-contradiction. Tier 2
  is **out of scope for this profile and module** (it is not
  deterministic). Profile conformance never implies the knowledge is
  correct — only that it is well-formed and coherent.

## 3. Frontmatter requirements

### 3.1 Required (all concept docs)

- `type` — REQUIRED by OKF. This profile additionally expects it to be a
  member of the closed type vocabulary (see `ARTIFACT-TYPES.md`). An
  out-of-vocabulary type is a **warning** (`PROF001`), not an error — the
  bundle stays OKF-valid and a new type can be promoted into the
  vocabulary deliberately.

### 3.2 Required per type

Each type in the vocabulary declares required extension keys. A missing or
empty required key is an **error** (`PROF002`). See the table in
`ARTIFACT-TYPES.md`. Summary:

- `Design Doc`, `Specification`, `Test Plan`, `Outcome` → `derived_from`
- `Code Module` → `derived_from`, `resource`
- `Review` → `targets`
- `Reference` → `resource`
- `Project Brief` → none (root concept)

### 3.3 Recommended

- `timestamp` (ISO 8601) — enables freshness checking. Absent timestamps
  produce a **warning** (`FRESH002`) on typed concepts, because without
  them stale-provenance detection is impossible.
- `produced_by`, `run_id` — provenance back to the execution that emitted
  the artifact. Informational; surfaced in the validator's `derived`
  output.

## 4. Reference resolution

The keys `derived_from`, `targets`, and `superseded_by` hold **concept id
references**. A reference resolves by:

1. stripping a leading `/` (bundle-relative form),
2. stripping a trailing `.md`.

So `/designs/api-client.generic.md` and `designs/api-client.generic` both
resolve to the concept id `designs/api-client.generic`. A reference that
does not resolve to an existing concept is an **error** (`REF001`) — this
is the central promotion of an OKF-tolerated condition into a defect.

Body cross-links (ordinary markdown links to `/x.md` or `./x.md`) are
resolved the same way, but an unresolved body link is only a **warning**
(`REF002`), preserving OKF's "may be not-yet-written knowledge" stance for
prose links while still surfacing it.

## 5. Supersession and retirement

A concept is **retired** if `deprecated: true` or it carries a
`superseded_by` reference. Retired concepts are excluded from duplicate
(`DUP001`) and orphan (`ORPH001`) findings. This mechanizes the
"check-before-you-create / supersede-don't-duplicate" memory policy: two
*live* concepts sharing a `resource` is a warning, but a live concept plus
a retired predecessor is correct.

## 6. Reserved files

Per OKF, `index.md` and `log.md` are reserved and are not concept
documents. `index.md` carries no frontmatter except optionally at the
bundle root (OKF §11). A non-root `index.md` with frontmatter is a
**warning** (`IDX001`). Index files are still parsed for their body links,
which feed reachability.

## 7. What this profile deliberately does NOT specify

- **Retrieval / write / eviction policy** — when to read memory, what to
  write back after a task, what to evict. That is orchestrator policy, not
  format, and is validated by behavior, not by this conformance check.
- **Truth, usefulness, contradiction** — Tier 2. Routed to the
  adversarial-review gate.
- **Storage/serving infrastructure** — a bundle is a directory; how it is
  hosted is out of scope (inherited from OKF non-goals).

## 8. Versioning

`okf-memory.profile.v1`. Minor revisions add types or optional keys
(backward compatible); a major revision may change required keys or
reference semantics. A bundle MAY declare the profile it targets via
`okf_memory_profile: "okf-memory.profile.v1"` in the bundle-root
`index.md` frontmatter (the only place OKF permits index frontmatter).
