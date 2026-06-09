---
name: tests
description: Transform a language-specific spec into a test suite that exercises the promised public behavior. This is the third stage in the alpha code pipeline.
version: 0.1.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [tests, testing, conformance, pipeline, contract-testing]
---

# Tests

Use this skill to transform a language-specific spec into a test suite.

This is the third transform in the pipeline:
1. language-agnostic design doc
2. language-specific spec
3. tests
4. implementation

## Purpose

Translate the language-specific spec into an executable behavioral contract in the target language's real test framework.

This stage operationalizes the contract defined upstream:
- the design doc defines semantic intent
- the spec defines the language-specific contract
- the tests make that contract executable

## Core principles

1. Test the spec, not the implementation.
   - The test suite should be derived from the spec and upstream design intent, not from the implementation.
   - Do not inspect an implementation to decide what tests should assert. That destroys the independence that makes conformance meaningful.

2. Test public behavior only.
   - Assert on observable behavior promised by the spec: return values, public state, documented side effects, error types, error codes, output formats, and externally visible transitions.
   - Do not assert on private fields, hidden intermediate state, algorithm choice, internal call order, or other implementation mechanism unless the spec explicitly makes them part of the public contract.

3. Cover the promised contract.
   - Every important spec promise should be exercised.
   - Include happy paths, rejection paths, edge cases, and boundary conditions where they are part of the contract.

4. Preserve independence.
   - The tests and implementation should both flow from the spec rather than from each other.
   - A passing test suite only means something if the tests were not reverse-engineered from the implementation.

5. Make judgment visible.
   - Non-obvious test design decisions should be annotated.
   - If the spec is genuinely too ambiguous to write a responsible test, surface the ambiguity rather than silently choosing an interpretation that may be wrong.

## Inputs

Required inputs:
- target project or repository path
- language-specific spec

Optional inputs:
- upstream design doc for semantic cross-checking
- target language, if not inferable from project context
- component or class scope for incremental test generation
- existing test files to revise or extend

## Expected output

Produce test files in the target language's test framework and expected test location, as defined by the project context or the spec's testing guidance.

The resulting suite should:
- exercise promised public behavior from the spec
- remain independent from implementation details
- be organized in a way that supports diagnosis when a test fails
- be concrete enough to guide implementation
- include annotations or notes for non-obvious test-design decisions when warranted

## What belongs in the test suite

Include tests for behavior such as:
- core public interfaces and procedures
- happy-path behavior
- validation failures and rejection paths
- documented error types and codes when relevant
- edge cases and boundary conditions that the spec commits to
- formatter or serialization behavior when the spec defines it
- language-specific decisions from the spec that are externally observable
- testable anti-pattern absence when the contract explicitly rules something out and absence can be verified through public behavior

## What does not belong in the test suite

Do not include tests that:
- depend on private implementation details
- lock in incidental implementation strategy
- assert behaviors the spec does not promise
- use the implementation itself as the source of truth for expected results
- conflate many unrelated assertions into one opaque mega-test when smaller contract-focused tests would be clearer

## Recommended organization

Organize tests by logical unit, such as:
- one file per major public component
- one section per public behavior family
- targeted tests for each error or rejection path
- targeted tests for formatter/output behavior when relevant

Prefer tests where one failure points to one violated promise.

## Traceability guidance

Maintain practical traceability from tests back to the spec.

That may include:
- test names that clearly correspond to spec promises
- grouping by spec section or component
- comments or notes for especially important conformance cases
- companion notes when needed for complex mappings

Rigid traceability syntax is not required, but a reviewer should be able to see what contract each test is exercising.

## Annotations and surfaced questions

This stage still involves judgment.

Use two mechanisms:

1. Judgment calls
   - Use when test design required non-obvious choices.
   - Record why a particular edge case, representative input, grouping strategy, or interpretation was chosen.

2. Surfaced questions
   - Use when the spec is too ambiguous to support a responsible test.
   - Record what promise is unclear, why it matters, and what clarification is needed.

Use surfaced questions sparingly. If a reasonable interpretation can be chosen faithfully and documented, do that. But do not hide genuine ambiguity in the test suite.

## What is especially worth annotating

At minimum, strongly consider annotating:
- non-obvious edge-case selection
- representative inputs chosen for broad behaviors
- interpretation of spec language that is technically underspecified in practice
- choices about how to split a broad contract into focused tests
- decisions about how to verify absence of a forbidden behavior through public signals

A test suite with zero annotations may be fine for very mechanical specs, but when important judgment was involved it should be visible.

## Procedure

1. Read the spec carefully.
   - Identify the promised public interfaces, behaviors, errors, observable outputs, edge conditions, and any testing guidance such as framework or test-target location.

2. Read the design doc if available.
   - Use it as an upstream semantic cross-check, especially for conformance cases and contract boundaries.

3. Determine the test target.
   - Use the test framework and target location defined by the project or by the spec.
   - If no test target can be determined, stop and surface that gap rather than inventing a structure blindly.

4. Check readiness of the spec.
   - If the spec still has blocking surfaced questions or unresolved ambiguities that prevent responsible tests, surface that clearly instead of guessing through them.

5. Build the coverage plan.
   - Map each important promised behavior to one or more tests.
   - Ensure coverage includes happy paths, rejection paths, and important edge cases.
   - Ensure every documented error type or public failure mode that matters is exercised.

6. Draft the tests.
   - Write tests in the real host-language test framework.
   - Keep tests focused on one contract promise when practical.
   - Group them by logical unit.

7. Record judgment calls.
   - Document meaningful test-design choices such as chosen edge cases, representative inputs, or interpretation decisions.

8. Surface unresolved questions.
   - If the spec is genuinely too ambiguous for a responsible test, raise that explicitly.

9. Apply the contract-boundary check.
   - Remove assertions that reach beyond what the spec actually promises.

10. Apply the implementation-independence check.
   - Remove anything that depends on internal mechanism or knowledge from an existing implementation.

11. Write the final test files to the target location.

12. Report the result briefly, including:
   - where the tests were written
   - target language and framework if known
   - whether judgment calls were recorded
   - whether blocking surfaced questions remain
   - the recommended next step: implement against the spec and run the tests as verification

## Revision mode

When revising an existing test suite:
- preserve tests that correctly encode the spec's public contract
- remove tests that drifted into implementation-detail assertions
- add missing coverage for important spec promises
- tighten organization so failures are easier to diagnose
- add missing judgment-call notes where earlier drafts hid non-obvious choices

## Done conditions

The test suite is ready for the next stage when:
- it exercises the important promised public behavior from the spec
- it does not depend on implementation internals
- it covers meaningful happy paths, rejection paths, and edge conditions from the contract
- it includes tests for important documented errors and observable failure modes
- it reflects the target language's real test framework and expected project layout
- it is concrete enough to guide implementation
- important test-design judgment calls are visible when needed
- blocking ambiguities are surfaced explicitly
- it passes the contract-boundary check
- it passes the implementation-independence check

The test suite is not ready when it merely mirrors an implementation, asserts private mechanism, or silently invents behaviors that the spec never promised.

## Reporting template

Use a brief completion message like:

Tests written to {path}.
Target language: {language}.
Test framework: {framework}.
Judgment calls recorded: {yes/no}.
Blocking surfaced questions remaining: {count}.
Next step: implement against the spec and use this suite for verification.
