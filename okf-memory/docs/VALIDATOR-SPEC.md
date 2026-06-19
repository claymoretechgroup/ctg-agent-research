# OKF Memory Validator Spec — Tier 1

Defines the deterministic validation that runs over an OKF memory bundle
after it is parsed. Mirrors the structure of the orchestrator's
`semantic-validator-spec-alpha-project-graph.md`: a structural phase
followed by a profile-semantic phase, fully deterministic, returning all
findings rather than the first.

## Scope

- **In scope (Tier 1):** structural OKF conformance + profile coherence.
  No model reasoning. Runnable in CI.
- **Out of scope (Tier 2):** truth, usefulness, semantic contradiction in
  prose. Requires an LLM-judge or human; routed to the orchestrator's
  adversarial-review gate. **Deferred — not implemented.**

## Validation phases

1. **Structural (OKF §9).** Every non-reserved `.md` parses; frontmatter
   is present and parseable; `type` is present and non-empty.
2. **Profile-semantic.** Type vocabulary, required keys, reference
   resolution, freshness, supersession, reachability.

A bundle is **Tier-1 conformant** only if it passes phase 1 and produces
no phase-2 **errors**.

## Check catalog

Each finding has a stable `code`, a `severity` (`error` | `warning`), the
`conceptId` it applies to, and a human `message`.

### Structural (errors)

| Code | Rule | Severity |
|------|------|----------|
| `OKF001` | A non-reserved `.md` file has no parseable frontmatter block | error |
| `OKF002` | Frontmatter is missing a non-empty `type` | error |

### Type vocabulary

| Code | Rule | Severity |
|------|------|----------|
| `PROF001` | `type` is not in the profile's closed vocabulary | warning |
| `PROF002` | A known type is missing a required extension key | error |

### Reference integrity

| Code | Rule | Severity |
|------|------|----------|
| `REF001` | A `derived_from` / `targets` / `superseded_by` reference does not resolve to an existing concept | error |
| `REF002` | A markdown body link to an in-bundle path does not resolve | warning |

OKF tolerates broken links; this profile **promotes structural provenance
references (`REF001`) to errors** while keeping prose links (`REF002`) as
warnings.

### Freshness

| Code | Rule | Severity |
|------|------|----------|
| `FRESH001` | A concept is older than a concept it `derived_from` (stale provenance) | warning |
| `FRESH002` | A typed concept has no `timestamp` (freshness uncheckable) | warning |

### Supersession / duplication

| Code | Rule | Severity |
|------|------|----------|
| `DUP001` | Two or more **live** (non-retired) concepts share the same `resource` | warning |

### Reachability

| Code | Rule | Severity |
|------|------|----------|
| `ORPH001` | A non-root concept is referenced by nothing (no `derived_from`/`targets` pointing at it, no body link, no index entry) | warning |

### Reserved files

| Code | Rule | Severity |
|------|------|----------|
| `IDX001` | A non-root `index.md` carries frontmatter (OKF §11 allows it only at the bundle root) | warning |

## Report shape

```json
{
  "valid": true,
  "errors": [],
  "warnings": [],
  "derived": {
    "conceptIds": ["briefs/api-client", "designs/api-client.generic"],
    "byType": { "Project Brief": 1, "Design Doc": 1 },
    "entryConceptIds": ["briefs/api-client"],
    "edges": [
      { "from": "designs/api-client.generic", "to": "briefs/api-client", "via": "derived_from" }
    ],
    "resourceMap": {}
  }
}
```

`valid` is `true` iff `errors` is empty. Warnings never affect `valid`.

## Principles (inherited from the project-graph validator)

1. **Deterministic.** No model reasoning in Tier 1.
2. **Separate phases.** Structural conformance before profile semantics.
3. **Return all findings.** Not just the first — easier to fix a bundle in
   one pass.
4. **Errors block, warnings inform.** Promotion of an OKF-tolerated
   condition to an error is a deliberate, documented profile decision.

## Error vs warning guidance

- **Errors** (block conformance): `OKF001`, `OKF002`, `PROF002`, `REF001`.
- **Warnings** (inform, triage): `PROF001`, `REF002`, `FRESH001`,
  `FRESH002`, `DUP001`, `ORPH001`, `IDX001`.

Warnings are candidates for promotion to errors as the profile hardens —
the same path the project-graph validator's open questions describe.

## Open questions

- Whether `PROF001` (unknown type) should become an error once the
  vocabulary stabilizes.
- Whether `ORPH001` should distinguish "never referenced" from "only
  referenced by retired concepts."
- Whether freshness should compare against `produced_by` run ordering when
  timestamps are absent.
- Whether `resource` equality for `DUP001` should normalize URLs.
