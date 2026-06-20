# CTG Test (ctg-js-test) — Language-Agnostic Design Document

> Stage-1 input for a code-generation PoC. This document describes the
> `ctg-js-test` framework as it actually exists in `src/`. Behavior and
> semantics follow the v2.2 behavioral source of truth; where the
> implementation diverges from v2.2, the **implementation wins** and the
> divergence is noted inline (look for "Note:").

---

## 1. Purpose

This document describes a pipeline-based test framework intended for
reimplementation in any language. A test is an ordered sequence of
operations (stages, asserts, chains) that act on a shared, threaded
state carrying a subject. The framework sequences the operations,
evaluates each outcome with a predicate, and records a result trace on
the state. The framework owns sequencing and correctness determination;
the caller owns delivery and formatting — the pipeline simply returns
the final state.

---

## 2. API Contract Table

One table per public class. Every public method is a row, named with a
plain-English description (no signatures). Static factory methods are
labeled `(static factory)`. Casing shown is canonical; language
implementations may adjust to local idiom.

### CTGTest (the pipeline)

| Method | Description |
|--------|-------------|
| `init` (static factory) | Create a new named pipeline (uses late-bound construction so subclasses inherit). |
| `label` (getter) | Return the pipeline's label. |
| `stage` | Append a subject-transforming operation; returns the same pipeline for chaining. |
| `assert` | Append a value-computing operation evaluated by a predicate; returns the same pipeline. |
| `chain` | Append an operation that runs another pipeline against the same state; returns the same pipeline. |
| `skip` | Append a skip directive that gates a target operation by label (optionally conditional); returns the same pipeline. |
| `start` | Execute the pipeline against a subject (or a pre-built state) with optional config; returns the final state. |

### CTGTestState (threaded state)

| Method | Description |
|--------|-------------|
| `init` (static factory) | Create a state from a label and subject. |
| `label` (getter/setter) | Get or set the pipeline label carried on the state. |
| `subject` (getter/setter) | Get or set the current subject. |
| `computed` (getter/setter) | Get or set the most recent assert-computed value. |
| `results` (getter) | Return the accumulated result list (same reference across reads). |
| `status` (getter) | Return the aggregate worst status derived from the results. |
| `addResult` | Append a result to the result list. |
| `toJSON` | Return a serialization-shaped object exposing label, subject, computed, results. |

### CTGTestResult (result value object + utilities)

| Method | Description |
|--------|-------------|
| `stageResult` (static factory) | Build a stage result (pass or error); computed/expected fields are unset. |
| `assertResult` (static factory) | Build an assert result (pass, fail, or error) carrying computed value and expected outcome. |
| `skippedResult` (static factory) | Build a skipped result; all evaluation fields are unset. |
| `statusLabel` | Resolve a status code to its human-readable label. |
| `aggregateStatus` | Derive the worst status from a result list (skipped ignored; empty list yields pass). |
| `countResults` | Count results by category (passed, failed, errored, skipped, total). |
| `sumDuration` | Sum a per-result duration field across a result list. |
| `report` | Assemble a root report object (name, status, counts, results). |
| `formatException` | Serialize an exception into a structured map (optional trace and caused-by). |
| `formatValue` | Serialize any value into a human-readable string. |

> Note: v1's template lists result utilities such as `assertAnyResult`,
> `chainResult`, and `chainMessage`. The implementation has **none** of
> these — assert-any is a predicate (`anyOf`), and chains produce no
> result entry of their own (so there is no chain-result builder or
> chain-message helper). v2.2 also does not require them.

### CTGTestError (typed framework error)

| Method | Description |
|--------|-------------|
| Constructor (by type name or numeric code) | Create a typed error; resolves the missing half (name/code) by lookup; message defaults to the type name. |
| `type` (getter) | Return the canonical type name. |
| `code` (getter) | Return the canonical numeric code. |
| `msg` (getter) | Return the human-readable message. |
| `data` (getter) | Return the optional structured context. |
| `lookup` (static) | Bidirectional lookup: name → code, code → name. |

> Note: this error class does **not** provide chainable `on`/`otherwise`
> handlers (v1 confirms they are out of scope; v2.2 leaves handler
> methods to implementation latitude and the implementation omits them).

### CTGTestPredicate (correctness primitive)

| Method | Description |
|--------|-------------|
| `init` (static factory) | Create a predicate from an expected outcome and an evaluation function. |
| `expectedOutcome` (getter) | Return the value the predicate checks against (for diagnostics). |
| `evaluate` (getter) | Return the evaluation function (computed value → boolean). |

### CTGTestPredicates (convenience predicate builders)

Each static method returns a `CTGTestPredicate`. This is the
domain-extension surface for new comparison modes.

| Method | Description |
|--------|-------------|
| `equals` (static factory) | Deep-strict equality against an expected value. |
| `notEquals` (static factory) | Deep-strict inequality against an expected value. |
| `isVoid` (static factory) | Value is null or unset. |
| `isNotVoid` (static factory) | Value is neither null nor unset. |
| `isTruthy` (static factory) | Value coerces to true. |
| `isFalsy` (static factory) | Value coerces to false. |
| `isTrue` (static factory) | Value is exactly boolean true. |
| `isFalse` (static factory) | Value is exactly boolean false. |
| `isInstanceOf` (static factory) | Value is an instance of the given constructor/type. |
| `isType` (static factory) | Value's runtime type name equals the given string. |
| `greaterThan` (static factory) | Value is greater than the expected value. |
| `lessThan` (static factory) | Value is less than the expected value. |
| `contains` (static factory) | String value includes the expected substring. |
| `matchesPattern` (static factory) | Value matches a regular expression (stateful-regex index is reset before each test). |
| `hasLength` (static factory) | Value's length/size/iteration count equals the expected count. |
| `anyOf` (static factory) | Value deep-equals at least one candidate in a list. |
| `satisfies` (static factory) | Value satisfies an arbitrary user predicate function (expected outcome is the wildcard `"*"`). |

### CTGTestConsoleFormatter (reference formatter)

| Method | Description |
|--------|-------------|
| `format` (static) | Transform a state into a human-readable text report; wraps non-framework errors as `FORMATTER_ERROR`. |

### CTGTestJsonFormatter (reference formatter)

| Method | Description |
|--------|-------------|
| `format` (static) | Transform a state into a pretty-printed JSON string; wraps non-framework errors as `FORMATTER_ERROR`. |
| `bigIntReplacer` (static) | Serialization replacer that renders arbitrary-precision integers as strings with an `n` suffix. |

### Not Part of the API — Do Not Implement

| Name | Reason |
|------|--------|
| CLI runner / test discovery / `setCliConfig` / `getCliConfig` | The framework ships **no** runner. `RUNNER_ERROR` is reserved for caller-written runners only. (v1 describes a runner; it does not exist.) |
| Built-in report structure with `duration_ms`, `message`, `type` fields per result | Results have exactly six fields (see §4); there is no per-result `type`, `message`, or `duration` field. |
| `assertAny` builder, `assertAnyResult`, `chainResult`, `chainMessage` | Replaced by the `anyOf` predicate; chains emit no own entry. |
| `on` / `otherwise` on the error class | Test errors are fix-the-code, not dispatch-and-handle. |
| Step-level error-recovery handlers (`errorHandler` / `recovered` status) | The implementation has **no** error-handler argument and **no** `recovered` status. (v1 has them; v2.2 and the code do not.) |
| `strict` / `loose` comparison config, overridable `compare`, debug snapshots, output modes, custom-formatter config keys | None exist. Comparison lives entirely in predicates; output/formatting is a caller concern. |

### Compatibility Policy

A conforming implementation targets this document only. It need not
match the JavaScript reference implementation's internal structure. If a
method, field, config key, or behavior is not in this document, it does
not exist. Method names here are canonical; implementations may adapt
casing to local idiom but must not rename core concepts.

---

## 3. Core Concepts

1. **Pipeline model — operations act on a threaded subject.** A
   *pipeline* is an ordered list of operations. A single *state* object
   threads through them, carrying the subject, the most recent computed
   value, the accumulated result trace, and the pipeline label. A
   *stage* transforms the subject; an *assert* computes a value to be
   checked; both read from and (for stages) write to the same state.

2. **Predicate-based assertions.** Correctness is determined by exactly
   one mechanism: an assert deposits a computed value, then the
   framework applies a *predicate* (expected outcome + boolean
   evaluation function) to that value. The assert handler never decides
   pass/fail; the pipeline does. Specialized assertions are just
   predicate constructors — the pipeline never learns about them.

3. **Chain / composition.** A *chain* runs another pipeline against the
   *same* state. Chain is the general-purpose composition mechanism
   (modular decomposition, reuse, shared setup). A chain that runs
   normally produces **no result entry of its own** — only its child
   results appear, each with the chain label prepended.

4. **Caller-owned reporting.** `start` returns the final state and stops.
   The framework never writes to output, chooses a formatter, or sets an
   exit code. Formatting and delivery are caller responsibilities. There
   are no static accumulators and no built-in runner (a single-collector
   runner cannot compose).

5. **Async-native — all handlers awaited.** Stage handlers, assert
   handlers, and skip conditions are all awaited before the framework
   proceeds. A handler may be synchronous or return a deferred value;
   the framework waits for the value to become available. `start`
   returns a deferred final state.

6. **Per-operation timeout.** Each operation has its own timeout window.
   An operation exceeding the window is recorded as an error, and its
   framework-owned slot deposit is rolled back (see §4). The timeout is
   per-operation, not cumulative, and applies inside chains. A timeout
   value of zero disables enforcement.

7. **Zero dependencies.** The framework depends only on the host
   language's standard library (the JS reference uses only the standard
   deep-equality and timer facilities). No third-party packages.

8. **Separation of definition from execution.** Builder methods only
   append operations and return the pipeline; they perform **no**
   validation. All validation (config, then pipeline structure) happens
   at `start`, before any operation runs. The same pipeline can run
   against different subjects.

---

## 4. Detailed Method Specifications

Signatures use the convention `method(required, optional?) -> return`.
Function arguments are written `(input -> output)` and abstract over
synchrony (the framework awaits each). Structures are given by shape:
`{ key: type }`, `list` / `[type]`, `map`.

### 4.1 Structures

```
STATE      :: { label: string, subject: any, computed: any, results: [RESULT] }
PREDICATE  :: { expectedOutcome: any, evaluate: (any -> bool) }
RESULT     :: { label: [string], skipped: bool, status: STATUS|unset,
                computedValue: any|unset, expectedOutcome: any|unset,
                error: ERROR|unset }
STATUS     :: PASS | FAIL | ERROR        (codes: PASS=0, FAIL=1, ERROR=2)
CONFIG     :: { haltOnFailure: bool, timeout: int }
ERROR      :: host-native exception type
```

`STATUS` carries exactly three values. There is **no** `recovered` or
`skip` status — "skipped" is a separate boolean field on `RESULT`, and
when it is true `status` is unset. Status severity ordering for
aggregation is ERROR(3) > FAIL(2) > PASS(1).

`RESULT` has exactly six fields and is immutable after construction
(frozen / read-only). There is no `type`, `message`, or `duration`
field on a result. (Note: `sumDuration` exists as a utility that reads a
per-result duration field, but the framework never populates one, so it
always sums to zero unless a caller attaches durations.)

### 4.2 CTGTest — pipeline builders

```
init(label) -> pipeline                              (static factory)
stage(label, (state -> any)) -> pipeline
assert(label, (state -> any), predicate) -> pipeline
chain(label, pipeline) -> pipeline
skip(targetLabel, (state -> bool)?) -> pipeline
```

Common builder behavior:
1. Append one operation record to the pipeline's internal list.
2. If the label argument is a string, trim it; otherwise store as-is
   (non-string labels are caught later at validation).
3. Return the same pipeline (mutable, fluent).
4. Perform **no** validation. Edge case: a builder accepts a missing or
   non-callable handler, an empty label, or a non-pipeline chain target
   without throwing — the error surfaces at `start`.

`skip` specifics: the directive has no label of its own; it is
identified by its `targetLabel`. A missing condition is normalized to
"unconditional" (stored as the null/none value). Builder order does not
matter — a skip may appear before or after its target.

The pipeline's internal operation representation (how stages, asserts,
chains, and skips are stored) is an implementation concern. No external
code inspects individual operation records.

### 4.3 CTGTest.start — execution

```
start(subjectOrState, config?) -> STATE        (deferred / awaited)
```

Behavior, in order:
1. **Resolve config.** Merge the caller's config over the defaults
   (`haltOnFailure: true`, `timeout: 5000`). If `timeout` is a finite
   number that is ≥ 0, truncate it toward zero to an integer. (Negative
   numbers are intentionally *not* truncated, so that a value like
   `-0.5` reaches validation and is rejected rather than becoming 0.)
2. **Validate config** (see §6 / §5). Throws on any problem.
3. **Validate the pipeline** recursively from depth 0 (see §5). Throws
   on any structural problem, including chain depth.
4. **Normalize input.** If the input is already a state instance (or a
   subclass instance), use it directly; otherwise wrap the raw value in
   a new state via `STATE.init(label, subject)`. Either way, overwrite
   the state's label with the pipeline's label.
5. **Execute the pipeline** against the state (see §4.4).
6. **Return the state** (the same object that was threaded through).

Edge cases: a raw subject of null or unset is accepted and wrapped. A
state subclass instance is passed through unwrapped, preserving its
extra fields. Validation throws propagate out of `start` (as a rejected
deferred value in async hosts) and never appear in `results`.

### 4.4 Execution algorithm (per pipeline, recursive)

Inputs: the pipeline, the shared state, the resolved config, and a
`labelPrefix` (the list of enclosing chain labels, empty at the top).

1. Build a skip-lookup map from `targetLabel` → condition for every skip
   directive in this pipeline.
2. For each operation in order (skip directives are not iterated as
   operations):
   a. Reset `state.computed` to unset.
   b. Compute `fullLabel = labelPrefix + [operation.label]`.
   c. **Skip check.** If a skip targets this operation's label:
      - If the condition is unconditional, or the awaited condition
        returns true: append `skippedResult(fullLabel)` and continue to
        the next operation.
      - If awaiting the condition throws: append a result with status
        ERROR and the caught error against this operation's `fullLabel`,
        then halt or continue per `haltOnFailure`. The target does not
        run.
      - If the condition returns false: the operation runs normally.
   d. Snapshot the framework-owned slots (`subject`, `computed`) for
      possible timeout rollback.
   e. **Dispatch by operation kind** (see below).
3. Return when the operation list is exhausted, or earlier if a halting
   result occurred under `haltOnFailure`.

**Stage:**
- Await the handler with the state. Write its return value to
  `state.subject`. Record a stage result with status PASS.
- If the handler throws (non-timeout): record a stage result with status
  ERROR and the caught error. The subject is unchanged (the deposit
  happens only after the handler returns). Halt or continue per
  `haltOnFailure`.
- If the handler exceeds the timeout: restore `subject` and `computed`
  from the snapshot, record a stage result with status ERROR and a
  framework-generated timeout error, then halt or continue.

**Assert:**
- Await the handler with the state. Write its return value to
  `state.computed`. Mark "handler succeeded." Then call the predicate's
  evaluation function on the computed value.
- Record an assert result with status PASS if the predicate returned a
  truthy value, otherwise FAIL. The result carries `state.computed` and
  the predicate's expected outcome. If FAIL and `haltOnFailure`, halt.
- Error cases:
  - **Timeout:** restore `subject` and `computed`; record an assert
    result with status ERROR, computed and expected **unset**, and the
    timeout error.
  - **Handler succeeded but predicate threw:** record status ERROR with
    `computedValue` = the handler's value, `expectedOutcome` = the
    predicate's expected outcome, and the thrown error.
  - **Handler threw before producing a value:** record status ERROR with
    computed and expected **unset** and the thrown error.
  - In all error cases, halt or continue per `haltOnFailure`.

**Chain:**
- Recurse into the child pipeline with the same state, the same config,
  and `labelPrefix + [chain.label]`. The chain itself appends **no**
  result entry.
- After the child returns, if `haltOnFailure` is true and the last
  appended result is a non-skipped FAIL or ERROR, halt the enclosing
  pipeline too. (This propagates halting outward through nested chains.)

**Timeout mechanism:** when `timeout > 0`, the operation handler runs
against a timeout window; whichever resolves first wins. On timeout, the
framework raises a host-native error tagged as a timeout, whose message
mentions the operation label and the timeout value. When `timeout == 0`,
the handler runs with no timeout window. The semantic guarantee is that
a timeout prevents the framework from recording the operation's
slot-deposit effect on `subject`/`computed`; it does not promise the
user's code is forcibly cancelled, nor does it roll back
extension-defined state fields or external side effects.

### 4.5 CTGTestState

```
init(label, subject) -> state                        (static factory)
addResult(result) -> void
toJSON() -> { label, subject, computed, results }
status (getter) -> STATUS    // delegates to aggregateStatus(results)
```

Construction defaults: `subject` unset, `computed` unset, `results`
empty, `label` empty string. Unknown construction options are ignored.
`subject`, `computed`, and `label` are mutable via setters; `results`
returns a stable reference. Subclasses are first-class (the framework
accepts and passes them through unwrapped, preserving domain fields).

### 4.6 CTGTestResult

```
stageResult(label, status, error?) -> result         (static factory)
assertResult(label, status, computedValue, expectedOutcome, error?) -> result   (static factory)
skippedResult(label) -> result                       (static factory)
statusLabel(code) -> string|unset
aggregateStatus([result]) -> STATUS
countResults([result]) -> { passed, failed, errored, skipped, total }
sumDuration([result]) -> int
report(name, [result]) -> { name, status, ...counts, results }
formatException(exception, includeTrace, causedBy?) -> map
formatValue(value) -> string
```

- `stageResult`: skipped = false; computed/expected = unset; error
  optional (only with ERROR status).
- `assertResult`: skipped = false; carries computed and expected; error
  optional.
- `skippedResult`: skipped = true; status, computed, expected, error all
  unset.
- All results are frozen after construction (assignment to any field
  throws).
- `aggregateStatus`: empty list → PASS; skipped results ignored; returns
  the highest-severity status present (ERROR > FAIL > PASS).
- `countResults`: every result increments `total`; skipped increments
  `skipped`; otherwise the status category.
- `report`: assembles `{ name, status, passed, failed, errored, skipped,
  total, results }`. (Note: this is a flat counts+results object; it is
  **not** the nested v1 "report structure" with per-step type/duration.)
- `formatException` → `{ class, message, code }` always, where `code` is
  the exception's code if present else null; adds `trace` when
  `includeTrace` is true; adds `data` when the exception carries one;
  adds `caused_by` when a pre-formatted caused-by map is provided.
- `formatValue` mapping (see §7 table for the exact outputs).

### 4.7 CTGTestError

```
constructor(typeOrCode, msg?, data?) -> error
lookup(key) -> code|name                             (static)
```

- Accepts a canonical type name (string) or numeric code; resolves the
  other half from the canonical table. An unknown name or code throws a
  **native** type error immediately (not a framework error).
- `msg` defaults to the type name when omitted or null; the native
  message property mirrors `msg`. An empty-string `msg` is preserved.
- `data` defaults to unset; any value (including 0, "", false, null) is
  preserved.
- Extends the host-native exception type (instances are catchable as
  both the native type and the framework error type and carry a stack).
- `lookup`: string → numeric code; integer → type name; anything else,
  or an unknown key, throws a native type error.

### 4.8 CTGTestPredicate / CTGTestPredicates

```
CTGTestPredicate.init(expectedOutcome, evaluate) -> predicate    (static factory)
```

A predicate stores an expected outcome (any value, for diagnostics) and
an evaluation function (any → bool). Subclasses are supported and remain
instances of the base type. A plain object with the same shape is **not**
a predicate (identity is by type, not by shape) — this matters because
asserts validate that the third argument is a real predicate.

`CTGTestPredicates` provides the builders in §2. Notable behaviors:
- `equals` / `notEquals` / `anyOf` use deep-strict equality (no type
  coercion; null and unset are distinct).
- `isVoid` / `isNotVoid` treat both null and unset as "void."
- `matchesPattern` resets the regex's stateful index before each test so
  global/sticky patterns return consistent results.
- `hasLength` checks a `.length` field, then a `.size` field, then
  counts via iteration, returning false for null/unset or
  non-measurable values.
- `satisfies` wraps an arbitrary function; its expected outcome is the
  wildcard string `"*"`.

---

## 5. Validation Rules

All validation runs at `start` before any operation executes: config
first, then the pipeline (recursively). Each rule lists the condition,
the resulting behavior, and the error type.

### Config validation

| Rule | Behavior | Error |
|------|----------|-------|
| Every config key is one of `haltOnFailure`, `timeout` | Unknown key rejected (data includes the key) | `INVALID_CONFIG` |
| `haltOnFailure` is a boolean | Non-boolean rejected (data: key, value, expected) | `INVALID_CONFIG` |
| `timeout` is a finite number | Non-number / NaN / infinite rejected (data: key, value, expected) | `INVALID_CONFIG` |
| `timeout` is ≥ 0 | Negative rejected (data: key, value, constraint `">= 0"`) | `INVALID_CONFIG` |

Valid `timeout` values are truncated toward zero before use; `0` is
valid and disables enforcement; fractional values like `1.999` truncate
to `1`.

### Pipeline validation (per pipeline, recursive)

| Rule | Behavior | Error |
|------|----------|-------|
| Chain nesting depth ≤ maximum (64) | Depth beyond the max rejected (data: label, depth, max) | `CHAIN_DEPTH_EXCEEDED` (code 1100) |
| Pipeline label is a non-empty string | Empty / whitespace-only / non-string rejected | `INVALID_OPERATION` |
| Each labeled operation (stage/assert/chain) has a non-empty string label | Empty / non-string rejected (data: label, operation index) | `INVALID_OPERATION` |
| Operation labels are unique within the pipeline | Duplicate rejected (data: label, first/duplicate index) | `INVALID_OPERATION` |
| Stage handler is callable | Non-callable rejected (data: label, got) | `INVALID_OPERATION` |
| Assert handler is callable | Non-callable rejected | `INVALID_OPERATION` |
| Assert predicate is a real predicate instance | Non-predicate rejected (data: label, got; a bare function adds a hint to use the predicate factory) | `INVALID_EXPECTED_OUTCOME` |
| Chain target is a pipeline instance | Non-pipeline rejected (data: label, got); valid targets are validated recursively at depth+1 | `INVALID_CHAIN` |
| Skip target label is a non-empty string | Empty / whitespace-only / non-string rejected | `INVALID_SKIP` |
| Skip condition is callable or absent | Non-callable, non-null condition rejected (data: target, got) | `INVALID_SKIP` |
| No two skip directives target the same label | Duplicate rejected (data: target) | `INVALID_SKIP` |
| Every skip target resolves to an operation in the **same** pipeline | Unresolved target rejected (data: target, available labels) | `INVALID_SKIP` |

Notes:
- Whitespace-only labels are rejected because labels are trimmed at
  build time, leaving an empty string.
- Skip target resolution is pipeline-local: a skip cannot target an
  operation inside a chained sub-pipeline, and vice versa. The same
  label in an outer and an inner pipeline are independent namespaces.
- Skip directives do not participate in the operation-label uniqueness
  namespace.
- Chain depth boundary: exactly the maximum (64) is allowed; one beyond
  is rejected. (Note: v2.2 frames depth enforcement as optional/
  non-canonical structural enforcement and the JS implementation
  realizes it as `CHAIN_DEPTH_EXCEEDED` = 1100, which sits in the
  reserved 1100–1199 structural range rather than the canonical 1xxx
  validation range.)

---

## 6. Error System

### Error table

| Type | Code | Category |
|------|------|----------|
| `INVALID_OPERATION` | 1000 | Validation (1xxx) |
| `INVALID_CHAIN` | 1001 | Validation |
| `INVALID_CONFIG` | 1002 | Validation |
| `INVALID_EXPECTED_OUTCOME` | 1003 | Validation |
| `INVALID_SKIP` | 1004 | Validation |
| `CHAIN_DEPTH_EXCEEDED` | 1100 | Structural enforcement (1100–1199, non-canonical) |
| `FORMATTER_ERROR` | 2000 | Runtime (2xxx) |
| `RUNNER_ERROR` | 2001 | Runtime (reserved for caller-written runners) |

> Note: v1's template uses `INVALID_STEP` (1000) and `INVALID_EXPECTED`
> (1003). The implementation uses `INVALID_OPERATION` (1000) and
> `INVALID_EXPECTED_OUTCOME` (1003), matching v2.2. v1's `INVALID_STEP`
> name does **not** exist. `CHAIN_DEPTH_EXCEEDED` (1100) exists in the
> implementation but is **not** in the v2.2 canonical table (v2.2 leaves
> structural limits implementation-defined in the 1100–1199 range).

### Error shape

A framework error carries `{ type, code, msg, data }`, extends the
host-native exception type, and is thrown/caught through the host's
normal exception mechanism.

- **Construction** accepts a canonical type name or a numeric code and
  resolves the other half from the canonical table (bidirectional). An
  optional message (defaulting to the type name) and optional structured
  `data` may be supplied. An unknown type/code throws a host-native type
  error immediately rather than producing a framework error.
- **Lookup** is the static bidirectional resolver: name → code,
  code → name; unknown input throws a host-native type error.
- **No handler chaining.** This class has no `on`/`otherwise` methods.

### Two error channels

1. **Framework errors** (the table above) are thrown for malformed
   definitions or config. They propagate out of `start` (or a builder)
   and never appear in `results`.
2. **Host-native exceptions** caught from user code (stage handler,
   assert handler, predicate evaluation, skip condition) during
   execution are stored in `RESULT.error` on an ERROR-status result.

### Error-to-conformance mapping

Every error type maps to at least one conformance case in §9:
`INVALID_OPERATION` (§9.7), `INVALID_CHAIN` (§9.5), `INVALID_CONFIG`
(§9.6), `INVALID_EXPECTED_OUTCOME` (§9.2), `INVALID_SKIP` (§9.4),
`CHAIN_DEPTH_EXCEEDED` (§9.5), `FORMATTER_ERROR` (§9.8). `RUNNER_ERROR`
is reserved and has no framework code path (it is exercisable only by
caller-written runners; covered by the error-construction cases in
§9.9).

---

## 7. Formatter Interface

A formatter is a caller-side component that transforms a final state
into output:

```
FORMATTER :: state -> output
```

The reference formatters expose a single static `format(state)`. Both
wrap any non-framework error raised during formatting as a
`FORMATTER_ERROR`, preserving the original message (and re-throwing an
already-framework error unchanged).

A formatter reads `state.label` and `state.results`. For each result it
has the six canonical fields plus optional aggregates via
`countResults` / `aggregateStatus`. Output structure is the formatter's
own choice; the framework joins label arrays only at the formatter
level, never semantically.

### Console formatter (reference)

Produces human-readable text with no trailing newline:

1. Header line: `Pipeline: ` + the state label.
2. A blank line.
3. One line per result: two leading spaces, a status tag padded to 10
   characters, then the label array joined by ` > `. Tags are `[PASS]`,
   `[FAIL]`, `[ERROR]`, `[SKIPPED]`.
   - After a FAIL line: a `computed:` detail line and an `expected:`
     detail line (each value rendered via `formatValue`, indented).
   - After an ERROR line (when an error is present): an `error:` detail
     line showing the error class name and message.
   - SKIPPED and PASS lines have no detail lines.
4. A blank line, then a `---` separator.
5. Summary line: `{passed} passed, {failed} failed, {skipped} skipped,
   {errored} errored ({total} total)`.
6. Final line: `Result: ` + the aggregate worst status, upper-cased.

### JSON formatter (reference)

Produces a pretty-printed (indented) JSON serialization of the state
(via the state's serialization shape: label, subject, computed,
results), with no trailing newline. Arbitrary-precision integers are
rendered as strings with an `n` suffix via the BigInt replacer.

### formatValue mapping (used by the console formatter)

| Value | Output |
|-------|--------|
| null or unset | `null` |
| boolean | `true` / `false` |
| number | decimal string; `NaN`, `Infinity`, `-Infinity` spelled out |
| arbitrary-precision integer | digits + `n` |
| string | single-quoted, with backslashes and single quotes escaped |
| function | `[Closure]` |
| symbol | `symbol(description)` |
| list/array | `array(N)` (N = length) |
| keyed collection (map) | `Map(N)` (N = size) |
| set collection | `Set(N)` (N = size) |
| any other object | `object(ConstructorName)` |

---

## 8. Scope Boundaries

### In Scope

- Sequential pipeline execution with subject threading.
- Stage (transform), assert (predicate check), and chain (composition)
  operations.
- Predicate-based correctness with a library of convenience predicate
  builders (including `anyOf` for multi-candidate matching).
- Conditional and unconditional skip directives (pipeline-local).
- Three-status model (PASS/FAIL/ERROR) plus a separate skipped flag,
  with severity-based aggregation.
- Halt-on-failure control and per-operation timeout with slot rollback.
- Async-native execution (all handlers awaited).
- A frozen six-field result value object and a typed framework error
  with bidirectional lookup.
- Caller-side reference formatters (console text, JSON).
- Domain extension via state subclassing, predicate builders, and
  pipeline subclassing.

### Out of Scope

- A built-in test runner, test discovery, or CLI (a single-collector
  runner cannot compose; `RUNNER_ERROR` is reserved for callers).
- Parallel/concurrent execution (operations are sequential by contract).
- Step-level error-recovery handlers and a `recovered` status.
- Strict/loose comparison config, an overridable `compare` method, or
  matcher objects (comparison lives in predicates).
- Debug subject snapshots, per-result durations/messages/types, output
  modes, or custom-formatter config keys.
- Mocking, stubbing, fixtures, coverage, watch mode, CI integration.
- Domain-specific operations (browser, DB, HTTP) — these belong in
  extension libraries built on the framework.

---

## 9. Conformance Test Cases

Pseudocode uses dot notation and generic structures. Handlers receive
the state (`s`) and return a value. `predicates.X(...)` denotes a
predicate builder. All `start` calls are awaited. Status names map to
codes PASS=0, FAIL=1, ERROR=2.

### 9.1 Stage pipeline (happy + threading)

- `init("p").stage("double", s -> s.subject * 2).start(5)` → final
  `subject == 10`; one result, status PASS, label `["double"]`,
  computed/expected unset, error unset.
- Two stages `add one` then `times three` on subject 2 → `subject == 9`;
  two PASS results in order.
- Stage returning null/unset → subject becomes that value (allowed).
- `computed` is reset to unset before every operation.
- Async stage handler is awaited; result reflects the resolved value.
- Stage handler throws (no halt) → status ERROR, `error` = the thrown
  value, subject unchanged.
- Raw subject is wrapped in a state; a passed-in state (or subclass) is
  used directly; the pipeline label always overwrites the state label.

### 9.2 Assert pipeline (happy + rejection)

- `assert("is ten", s -> s.subject, predicates.equals(10)).start(10)` →
  PASS; `computedValue == 10`, `expectedOutcome == 10`.
- Failing assert (no halt) → FAIL; computed and expected populated.
- Assert never mutates the subject; computed does not leak into the next
  operation.
- Handler throws before producing a value → ERROR; computed and expected
  **unset**; error captured.
- Handler succeeds but predicate throws → ERROR; computed = handler
  value, expected = predicate's expected outcome, error captured.
- Async assert handler resolving to a value → PASS/FAIL accordingly;
  async rejection → ERROR.
- **Rejection — predicate argument is not a predicate** → throws
  `INVALID_EXPECTED_OUTCOME` (1003). A bare function as the predicate
  also throws 1003 and the error data includes a hint referencing the
  predicate factory. Null, unset, a string, a number, and a
  plain object of predicate-like shape all throw 1003.

### 9.3 Chain composition

- Chain prepends its label to each child result label
  (`["wrapper", "step-a"]`); nested chains stack (`["outer","inner",
  "step"]`).
- A chain produces **no** entry of its own: one child → one result; an
  empty child pipeline → zero results; two children → two results.
- Subject mutations inside a chain are visible outside it; outer and
  inner handlers receive the *same* state identity (and it is the object
  `start` returns).
- Under halt-on-failure true, a FAIL/ERROR inside a chain halts the
  outer (and all enclosing) pipelines, and the next outer operation does
  not run; under false, the outer continues.
- Config (halt-on-failure, timeout) is shared with chained pipelines.

### 9.4 Skip directives

- Unconditional `skip("x")` → target gets a skipped result (skipped =
  true, status unset, computed/expected/error unset); the subject is not
  transformed by the skipped operation. Skip order in the builder does
  not matter.
- Conditional skip with condition false → target runs normally; with
  condition true → target skipped. The condition sees the current state
  (including prior mutations). Async conditions are awaited.
- Skip on a chain: skipped chain → a single skipped result with the
  chain label and no child results (child operations do not run);
  not-skipped → normal child results.
- Skip condition throws → the **target** gets an ERROR result (label =
  target, skipped = false, error captured); target does not run; halts
  or continues per halt-on-failure.
- A skip never produces its own result entry.
- **Rejections** (`INVALID_SKIP`, 1004): missing/unknown target;
  empty or whitespace-only target; non-callable condition (data.got set);
  duplicate skip for the same target; outer skip targeting an
  inner-pipeline step (and vice versa). Null/unset conditions are valid
  (unconditional).

### 9.5 Chain validation

- Chain target is a plain object, a function, null, or a string →
  `INVALID_CHAIN` (1001); data includes the chain label and the target's
  type.
- Nesting exactly at the maximum (64) is allowed; one level beyond is
  rejected with `CHAIN_DEPTH_EXCEEDED` (1100); data includes `depth` and
  `max == 64`.

### 9.6 Config validation

- Unknown config key (alone or alongside valid keys) → `INVALID_CONFIG`
  (1002); data.key names the offending key.
- `haltOnFailure` not a boolean (string, number, null, unset) → 1002;
  data has key, value, expected `"boolean"`.
- `timeout` not a finite number (string, boolean, null, NaN, ±Infinity)
  → 1002; data has key, value, expected `"non-negative integer"`.
- `timeout` negative (e.g. -1, -0.5) → 1002; data has constraint
  `">= 0"`.
- `timeout: 0` is valid (disables timeout). Fractional positive timeouts
  truncate (5000.9 → 5000; 0.7 → 0; 1.999 → 1).
- Empty config and omitted config both apply the defaults
  (halt-on-failure true, timeout 5000).

### 9.7 Operation validation

- Empty or whitespace-only pipeline label → `INVALID_OPERATION` (1000).
- Empty operation label → 1000; data.label is the empty string.
- Non-callable / null stage or assert handler → 1000; data.got names the
  type.
- Duplicate operation labels in the same pipeline → 1000; data.label is
  the duplicate.
- Validation occurs only at `start`: building a malformed pipeline does
  not throw until `start` is called.

### 9.8 Formatter behavior

- Console formatter on a representative state produces, in order: the
  `Pipeline: <label>` header, a blank line, one padded-tag line per
  result (with FAIL → computed/expected detail lines, ERROR → an
  `error:` detail line, SKIPPED/PASS → none, multi-segment labels joined
  by ` > `), a blank line, `---`, a summary count line, and a
  `Result: <STATUS>` line; no trailing newline.
- Summary counts and the worst-status result line reflect the results
  (e.g. mixed set → `2 passed, 1 failed, 1 skipped, 1 errored
  (5 total)` and `Result: ERROR`); empty results → all zeros and
  `Result: PASS`.
- JSON formatter returns a pretty-printed, parseable JSON string (no
  trailing newline) containing label, subject, and the results array;
  arbitrary-precision integers serialize to `"<digits>n"` strings.
- A formatter encountering a non-framework error (e.g. a throwing label
  getter, a circular subject) throws `FORMATTER_ERROR` (2000) preserving
  the original message.

### 9.9 Error construction and lookup

- Construct by name → resolves the code; construct by code → resolves
  the name (for every canonical type, including `CHAIN_DEPTH_EXCEEDED`
  ↔ 1100 and `RUNNER_ERROR` ↔ 2001).
- Message defaults to the type name; an explicit message (including
  empty string) is preserved; `data` defaults to unset and preserves any
  value (0, "", false, null).
- An instance is both a native exception and a framework error, has a
  stack, and survives throw/catch with all fields intact.
- Unknown type name or unknown code (construction or `lookup`) throws a
  host-native type error.
- `lookup(name)` → code; `lookup(code)` → name.

### 9.10 Result value object and aggregation

- `stageResult`, `assertResult`, `skippedResult` each produce exactly
  the six canonical fields and **no** `type`, `message`, or `duration`
  field; all fields are read-only (reassignment throws).
- `aggregateStatus`: empty → PASS; all-PASS → PASS; worst FAIL → FAIL;
  worst ERROR → ERROR; ERROR outranks FAIL regardless of order; skipped
  results are ignored; all-skipped → PASS.
- `countResults`: zeros for empty; categorizes pass/fail/error/skip;
  total equals the sum of categories.
- `formatException`: always has class, message, code (null when absent);
  includes `trace` only when requested; includes `data` when present;
  includes `caused_by` only when a pre-formatted caused-by map is given.
- `formatValue`: matches the §7 mapping table across all listed types.

### 9.11 Predicate behavior

- `predicate.init(expected, fn)` exposes `expectedOutcome` and
  `evaluate`; the evaluation function returns the function's boolean;
  subclasses remain instances of the base; a same-shaped plain object is
  not an instance.
- Builders behave per §4.8: `equals`/`notEquals`/`anyOf` use deep-strict
  equality with no coercion; `isVoid`/`isNotVoid` treat null and unset
  alike; `matchesPattern` is stable across repeated calls with global/
  sticky flags; `hasLength` works on length-bearing, size-bearing, and
  iterable values and is false for null/unset; `satisfies`' expected
  outcome is `"*"`.

### 9.12 Timeout

- An operation finishing within the timeout passes; one exceeding it →
  ERROR with a message mentioning "timed out" and the timeout value.
- On timeout, the operation's return value is **not** applied: a stage's
  subject and an assert's computed are restored to their pre-operation
  values (computed is unset due to the per-operation reset).
- A regular handler throw does not "roll back" (the deposit simply never
  happened): subject/computed keep their pre-operation values.
- `timeout: 0` disables enforcement (slow operations pass).
- Timeout is per-operation, not cumulative; it applies inside chains
  (with label prepending) and triggers halt/continue per halt-on-
  failure.

---

## 10. Implementation Checklist

Dependency-ordered: foundational types first, then the pipeline, then
formatters.

1. **CTGTestError** — canonical type/code table (including
   `CHAIN_DEPTH_EXCEEDED` 1100 and reserved `RUNNER_ERROR` 2001),
   constructor by name-or-code with default message, bidirectional
   `lookup`, extends the native exception type.
2. **CTGTestPredicate** — value type with `init`, `expectedOutcome`,
   `evaluate`; subclass-friendly.
3. **CTGTestResult** — frozen six-field value object; status/severity
   constants; the three factories; `statusLabel`, `aggregateStatus`,
   `countResults`, `sumDuration`, `report`, `formatException`,
   `formatValue`.
4. **CTGTestState** — threaded state with subject/computed/results/label,
   `addResult`, `status` (delegating to `aggregateStatus`), `toJSON`,
   `init`; subclass passthrough.
5. **CTGTestPredicates** — the convenience builders (depends on the
   predicate type and a deep-equality facility).
6. **CTGTest** — builders (`stage`, `assert`, `chain`, `skip`, `init`,
   `label`) with no build-time validation; config resolution; config and
   recursive pipeline validation; the execution algorithm (subject
   threading, skip handling, halt-on-failure, per-operation timeout with
   slot rollback, chain recursion and label prepending, the assert
   error-path distinctions); `start`.
7. **CTGTestConsoleFormatter** — human-readable text per §7, with
   `FORMATTER_ERROR` wrapping.
8. **CTGTestJsonFormatter** — pretty-printed JSON per §7, with the
   BigInt replacer and `FORMATTER_ERROR` wrapping.
