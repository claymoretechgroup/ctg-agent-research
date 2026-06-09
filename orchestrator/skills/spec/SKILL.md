---
name: spec
description: Transform a language-agnostic design document into a language-specific implementation spec. This is the second stage in the alpha code pipeline.
version: 0.1.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [spec, implementation-spec, language-specific, pipeline, traceability]
---

# Spec

Use this skill to transform a language-agnostic design doc into a language-specific implementation spec.

This is the second transform in the pipeline:
1. language-agnostic design doc
2. language-specific spec
3. tests
4. implementation

## Purpose

Translate the design doc into a concrete implementation contract for a specific target language.

This stage is downstream from the design-doc layer, so it has a stronger upstream reference than the first transform. Its job is not to redefine the system's semantics. Its job is to realize those semantics in a host language by:
- mapping cross-language concepts into language-specific constructs
- resolving language-specific decisions that the design doc intentionally deferred
- preserving traceability back to the design doc
- preparing a clean handoff into tests and implementation

## Core principles

1. Preserve semantic intent.
   - The spec realizes the design doc. It does not invent new product behavior.
   - If the design doc is silent on a behavior, do not casually add it. Either resolve a language-specific detail that was intentionally deferred, or surface a question / explicit assumption.

2. Be concretely language-specific.
   - This layer should pin down the target language's concrete structures, interfaces, naming, error handling shape, packaging choices when relevant, and other implementation-facing decisions needed before writing tests and code.

3. Maintain traceability.
   - Important spec decisions should be traceable back to the source design doc.
   - A reviewer should be able to tell what design concept, invariant, interface, or deferred decision each spec section is realizing.

4. Respect style and idiom.
   - The spec should follow the target language's style guidance and idiomatic patterns.
   - Language-specific realizations should feel natural in the target ecosystem rather than mechanically translated.

5. Make judgment visible.
   - Non-obvious realization decisions should be documented.
   - Genuine ambiguity in the design doc should be surfaced instead of hidden behind confident prose.

## Inputs

Required inputs:
- design doc
- target project or repository path
- target language, either explicit or inferable from project context

Optional inputs:
- language style guide
- existing spec to revise
- project-local docs or conventions that constrain the target language implementation

## Expected output

Produce a markdown implementation spec that:
- is specific to the target language
- preserves the design doc's semantic intent
- makes required language-specific decisions explicit
- provides enough structure to drive tests and implementation
- includes traceability to the design doc for important realized concepts
- includes judgment calls and surfaced questions when warranted

## What belongs in the spec

Include language-specific decisions such as:
- concrete public interfaces
- type or data structure realization
- module / package / namespace organization when relevant
- error and failure handling shape
- async vs sync choices when relevant
- serialization / formatting choices when relevant
- validation strategy where the design doc deferred it to the language layer
- concrete test target information that the next stage needs

## What does not belong in the spec

Do not include:
- full implementation code
- arbitrary new product behavior not grounded in the design doc
- incidental experimentation or coding tricks
- unnecessary low-level details that belong in implementation rather than the spec
- silent overrides of design-doc intent

## Recommended document shape

Use a structure like this unless the project strongly suggests a better one:
- Title / target language
- Overview
- Source design doc and traceability notes
- Language-specific architecture or module layout
- Public interfaces / public surface
- Concrete type and data-model realization
- Error and edge-case handling
- Language-specific decisions and resolutions
- Test target / testing expectations
- Deferred items or blocking questions
- Judgment calls / rationale

If the project benefits from a realization map at the top, include one.

## Traceability guidance

Maintain explicit traceability for important elements, especially:
- public interfaces
- key data structures or types
- error model decisions
- deferred design-doc items that are resolved here
- test-target decisions needed by the next layer

This does not require one rigid format, but it should be clear what each major section is realizing from the design doc.

## Annotations and surfaced questions

This stage still involves judgment, even though it has a stronger upstream artifact than the design-doc layer.

Use two mechanisms:

1. Judgment calls
   - Use when the transform chose among defensible language-specific realizations.
   - Record the decision, important alternatives, and why the chosen realization best fits the design doc plus target-language idioms.

2. Surfaced questions
   - Use when the design doc does not provide enough information to make a responsible language-specific decision.
   - Record what is missing, why it matters, and what clarification is needed.

Unlike casual uncertainty, surfaced questions are blocking when they leave the spec unable to responsibly support tests or implementation.

## What is especially worth annotating

At minimum, strongly consider annotating:
- non-obvious mappings from abstract design concepts to concrete language constructs
- major naming decisions for public types, modules, or interfaces
- resolutions of design-doc items that were explicitly deferred to the language-specific layer
- meaningful error-model choices
- important formatter / serialization decisions when relevant
- convenience API decisions when relevant
- test-target choices that constrain the next stage

A spec with zero judgment calls is suspicious unless the mapping from design doc to language is unusually mechanical.

## Procedure

1. Read the design doc carefully.
   - Identify the core semantics, interfaces, invariants, constraints, deferred language-specific decisions, and any surfaced questions that remain unresolved.

2. Determine the target language and project context.
   - Infer the language from the project path when possible, or use the explicit language input.
   - Read any available style guide or project-local conventions.
   - If an existing spec exists and revision is intended, read it before rewriting.

3. Check readiness of the design doc.
   - If the design doc still has unresolved questions that block responsible language realization, surface that clearly in the spec work rather than guessing past it.

4. Build the realization plan.
   - Map abstract concepts from the design doc into concrete language constructs.
   - Decide what must be pinned down at the spec layer versus what can remain implementation detail.

5. Resolve language-specific decisions.
   - Realize deferred items the design doc intentionally left to the language-specific layer.
   - Make choices that are idiomatic for the target language while staying faithful to the design intent.

6. Draft the spec.
   - Write a concrete, implementation-facing artifact that a language engineer could use to write tests and code.
   - Prefer clarity and auditability over ornamental detail.

7. Record judgment calls.
   - Document non-obvious realization choices, major naming decisions, meaningful error or interface decisions, and important tradeoffs.

8. Surface unresolved questions.
   - If a missing design decision prevents responsible realization, call it out explicitly instead of inventing behavior.

9. Apply the faithfulness check.
   - Reconcile the spec against the design doc and ensure that important design semantics were realized rather than lost or casually expanded.

10. Apply the implementation-boundary check.
   - Remove details that belong in code rather than in the spec.

11. Write the final spec to the requested output path.

12. Report the result briefly, including:
   - where the spec was written
   - target language
   - whether judgment calls were recorded
   - whether blocking surfaced questions remain
   - the recommended next step: generate tests from the spec

## Revision mode

When revising an existing spec:
- preserve valid traceability to the design doc
- preserve sound language-specific decisions unless they are wrong, outdated, or inconsistent
- remove behavior that drifted beyond the design doc
- improve clarity, completeness, and implementation usefulness
- add missing judgment calls and surfaced questions where the prior draft hid them

## Done conditions

The spec is ready for the next stage when:
- it realizes the important design-doc concepts in target-language terms
- it does not add new product behavior beyond the design doc
- it resolves the language-specific decisions needed before tests and implementation
- it is traceable back to the design doc at least for the major realized concepts
- it follows the target language's style and idioms
- it is concrete enough to drive tests and implementation
- important judgment calls are visible
- blocking unknowns are surfaced explicitly
- it passes the faithfulness check
- it passes the implementation-boundary check

The spec is not ready when it is merely a polished paraphrase of the design doc, or when it quietly invents behavior under the guise of language-specific detail.

## Reporting template

Use a brief completion message like:

Spec written to {path}.
Target language: {language}.
Judgment calls recorded: {yes/no}.
Blocking surfaced questions remaining: {count}.
Next step: generate tests from this spec.
