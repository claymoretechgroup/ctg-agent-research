---
name: implementation
description: Transform a language-specific spec and its test suite into a working implementation. This is the fourth stage in the alpha code pipeline.
version: 0.1.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [implementation, coding, conformance, pipeline, verification]
---

# Implementation

Use this skill to transform a language-specific spec and its test suite into a working implementation.

This is the fourth transform in the pipeline:
1. language-agnostic design doc
2. language-specific spec
3. tests
4. implementation

## Purpose

Translate the language-specific spec into actual source code and iterate until the implementation satisfies the executable contract defined by the test suite.

This is the layer where mechanism finally appears. The upstream layers describe intent, realization, and executable contract. This layer decides how to realize that contract concretely in code.

## Source-of-truth order

At this stage, use sources in this order:
1. spec as the primary implementation contract
2. tests as executable verification of the contract
3. design doc as upstream architectural context when needed

The implementation should be built from the spec, not reverse-engineered from the tests.

## Core principles

1. Build from the spec.
   - The spec is the source of truth for what must be implemented.
   - The tests are for verification, not for deciding what the product should do.
   - If the spec promises behavior the tests do not fully cover, you still implement that behavior.

2. Use tests as verification, not as design input.
   - Run the tests repeatedly to check progress.
   - Do not treat the current test suite as the full definition of the system.
   - Do not shape the implementation only around what happens to be asserted today.

3. Respect contract boundaries.
   - Do not add product behavior beyond the spec.
   - Do not silently rewrite tests or reinterpret the spec just to make the implementation pass.
   - If tests and spec conflict, surface the conflict rather than guessing.

4. Follow language style and project conventions.
   - Use the target language's idioms, code style, and project layout.
   - Prefer code that reads naturally in the host ecosystem.

5. Iterate to clean verification.
   - Implement, run verification, inspect failures, fix issues, and rerun until the contract is satisfied.
   - Completion requires both passing tests and reasonable confidence that major spec entities have actually been realized.

6. Make non-obvious implementation judgment visible.
   - Some implementation choices are not mechanically determined by the spec.
   - Document meaningful choices such as data-structure selection, file organization, error-handling shape, and important tradeoffs when they are non-obvious.

## Inputs

Required inputs:
- target project or repository path
- language-specific spec
- test suite

Optional inputs:
- upstream design doc for architectural context
- language style guide
- project-local conventions or build/test instructions
- component or class scope for incremental implementation
- continue/resume context for interrupted work

## Expected output

Produce source code in the project's expected source layout such that:
- the implementation realizes the important entities and behaviors defined by the spec
- the relevant tests pass cleanly
- the code follows target-language style and project conventions
- no known spec/test/design conflicts are hidden under ad hoc fixes
- meaningful implementation judgment calls are visible when warranted

## What belongs in implementation

Implementation may decide concrete mechanism such as:
- internal data structures
- control flow and algorithm shape
- file/module/class organization within project conventions
- private helpers and internal abstractions
- performance-minded choices where the spec allows multiple defensible approaches
- concrete error-handling mechanics that still preserve the specified public contract

## What does not belong in implementation

Do not:
- invent new product behavior beyond the spec
- treat test expectations as permission to override the spec
- silently patch or weaken tests just to get green results
- bury genuine spec ambiguity inside arbitrary implementation choices
- introduce anti-patterns that upstream layers explicitly ruled out

## Verification model

Passing tests are necessary but not always sufficient.

Use two checks together:
1. the tests pass
2. the implementation appears to realize the important entities and behaviors the spec defines, including any major items the tests may not exhaustively cover

High-confidence completion comes from both.

## Annotations and surfaced questions

This stage still involves judgment.

Use two mechanisms:

1. Judgment calls
   - Use when the implementation required a non-obvious but defensible decision.
   - Record what was chosen, what alternatives mattered, and why the chosen approach best fits the spec, tests, and language idioms.

2. Surfaced questions
   - Use when implementation is blocked by a real gap or conflict.
   - Typical cases:
     - the spec is too ambiguous to implement responsibly
     - the tests appear to assert behavior the spec does not promise
     - project verification commands or runtime assumptions are missing
   - Record what is unclear, what layer owns the fix, and what must change before implementation can continue.

At this stage, surfaced questions should be relatively rare because earlier layers should have handled most ambiguity. But when they occur, they should block completion instead of being guessed through.

## What is especially worth annotating

At minimum, strongly consider annotating:
- non-obvious internal representation choices
- major file or module organization decisions
- meaningful error-handling shape decisions where the public contract allowed multiple realizations
- performance or resource tradeoffs made under an otherwise valid contract
- decisions made where the spec allowed more than one idiomatic implementation approach

## Procedure

1. Read the spec carefully.
   - Identify the entities, public behaviors, invariants, constraints, documented errors, and any explicitly deferred implementation freedoms.

2. Read the test suite.
   - Use it to understand verification expectations and coverage.
   - Do not use it as the design source.

3. Read the design doc if needed.
   - Use it only for upstream architectural context or to understand rationale behind the spec.

4. Determine the execution and verification interface.
   - Identify the project's real verification command or runner.
   - Prefer project-defined wrappers or commands when they exist.
   - If the project uses a staging environment, Makefile, container runner, or other wrapper, use that interface.
   - If no runnable verification path can be identified, surface that as a blocking gap.

5. Check readiness.
   - If the spec still has blocking surfaced questions, or if the tests appear to conflict materially with the spec, stop and surface that rather than coding through it.

6. Build the implementation plan.
   - Start with foundational components and work upward through dependent ones.
   - Decide a reasonable order that minimizes churn and supports fast verification.

7. Implement incrementally.
   - Write or update source files to realize the spec.
   - Scope to a component when incremental implementation is requested.

8. Run verification.
   - Run the project's verification command.
   - Use narrower test targeting when helpful for fast iteration, then rerun broader verification.

9. Fix failures and iterate.
   - Read failures carefully.
   - Fix code when the implementation is wrong.
   - Surface conflicts when the failure reveals a spec gap or overreaching test.
   - Repeat until verification is clean.

10. Apply the spec-realization check.
   - Re-read the spec and verify that important entities and promised behaviors have corresponding implementation, even if the current tests did not explicitly catch every omission.

11. Apply the anti-pattern check.
   - Re-check upstream constraints and ensure prohibited patterns were not introduced during implementation.

12. Record judgment calls.
   - Document meaningful implementation decisions that were not mechanically forced by the spec.

13. Surface unresolved questions.
   - If progress is blocked by a genuine upstream issue, record it explicitly along with the owning layer.

14. Write the final implementation to the project's source layout and report the result.

## Revision / continue mode

When resuming or revising implementation work:
- preserve correct code that already conforms to the spec
- avoid churn that is unrelated to the contract
- continue from the current implementation and verification state
- re-check whether previous blockers are now resolved before proceeding
- keep the source-of-truth order intact: spec first, tests second, design doc third

## Done conditions

The implementation is ready when:
- the relevant test suite passes cleanly
- the important entities and behaviors from the spec are realized in code
- the code follows target-language style and project conventions
- no known spec/test/design conflict is being hidden inside the implementation
- upstream anti-pattern constraints are still respected
- meaningful implementation judgment calls are visible when needed
- any genuine remaining blockers are surfaced explicitly instead of guessed through
- it passes both the verification check and the spec-realization check

The implementation is not ready when it only passes tests by exploiting gaps in coverage, when it silently diverges from the spec, or when it encodes unresolved ambiguity as arbitrary code behavior.

## Reporting template

Use a brief completion message like:

Implementation written to {path}.
Target language: {language}.
Verification command: {command}.
Tests passing: {summary}.
Judgment calls recorded: {yes/no}.
Blocking surfaced questions remaining: {count}.
Next step: review the implementation and verify any remaining conformance concerns.
