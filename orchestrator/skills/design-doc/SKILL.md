---
name: design-doc
description: Draft or revise a language-agnostic design document from source artifacts, requirements, or an existing draft. This is the first and most judgment-heavy stage in the alpha code pipeline.
version: 0.1.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [design-doc, architecture, specification, pipeline, language-agnostic]
---

# Design Doc

Use this skill to produce or revise the language-agnostic design document that anchors the rest of the alpha pipeline.

This is the first transform in the pipeline:
1. language-agnostic design doc
2. language-specific spec
3. tests
4. implementation

## Purpose

Transform existing project artifacts into a design document that captures the system's semantic core without committing to any specific implementation language.

This stage is harder than downstream stages because it has no authoritative upstream artifact to compare against. The output is an approximation of owner intent reconstructed from source material. Because of that, the skill must do two things well:
- produce the best design doc it can from the available artifacts
- make its non-obvious judgment calls visible for human review

## Core principles

1. Preserve semantics, not accidents.
   - Keep cross-language behavior, invariants, interfaces, workflows, contracts, domain concepts, and architectural constraints that are truly part of the system.
   - Discard implementation accidents such as file layout, incidental class names, framework-specific syntax, host-language ergonomics, and packaging conventions unless they are semantically required.

2. Stay language-agnostic.
   - Do not write the design doc in terms of one host language's syntax, idioms, framework APIs, or execution model unless the source material proves a concept is inherently language-bound.

3. Make judgment visible.
   - If the transform had to decide how to elevate, merge, rename, defer, or discard a concept, record that decision.
   - If the source material is genuinely insufficient to decide, surface a question instead of pretending certainty.

4. Optimize for human review.
   - The design doc must be easy for an owner or reviewer to audit for omissions, wrong abstractions, and over-eager discards.

## Inputs

Supported input modes:
- source code directory
- requirements or product description
- existing design doc to revise
- mixed project artifacts such as docs, notes, README files, diagrams, API descriptions, or partial drafts

## Expected output

Produce a markdown design document that:
- is language-agnostic
- captures the system's semantic core
- clearly distinguishes stable cross-language intent from implementation-specific choices
- includes visible judgment calls and surfaced questions when warranted
- is suitable as the upstream artifact for the language-specific spec stage

## Recommended document shape

Use a structure like this unless the project's shape strongly suggests a better one:
- Title
- Overview / Purpose
- Scope
- Core concepts
- Behavioral or semantic model
- External interfaces or interaction model
- Invariants and constraints
- Error or failure semantics if relevant
- Deferred language-specific decisions
- Open questions / surfaced questions
- Judgment calls / rationale

Do not force a rigid template when the material does not warrant it. Prefer a reviewable artifact over perfect template conformity.

## Annotations and surfaced questions

This stage should expose uncertainty rather than hide it.

Use two mechanisms:

1. Judgment calls
   - Use when the skill resolved an ambiguity using reasoned judgment.
   - Record what decision was made, what alternatives were considered, and why the chosen framing is most faithful to the source material.

2. Surfaced questions
   - Use when the source artifacts do not provide enough information to decide confidently.
   - Record the unresolved question, why it matters downstream, and what clarification would unblock the next layer.

A design doc with zero judgment calls is suspicious unless the source material is truly trivial. This stage almost always requires interpretation.

## What should usually be preserved

Preserve when present and semantically meaningful:
- domain concepts and entities
- cross-language workflows and state transitions
- external behavior and user-visible contracts
- validation or business rules that are part of the product semantics
- architectural invariants
- interface boundaries
- failure modes and recovery expectations
- canonical terminology that should remain stable across implementations

## What should usually be discarded or deferred

Discard or defer unless semantically essential:
- host-language syntax
- framework-specific APIs
- file and module layout
- incidental class or method names
- packaging conventions
- low-level execution mechanics
- language-specific ergonomics
- convenience wrappers that are not part of the core system contract

When discarding or deferring a non-obvious concept, record it in judgment calls.

## Procedure

1. Read the source material.
   - If the source is a directory, inspect the relevant code and project docs.
   - If the source is a requirements artifact, read it end to end.
   - If revising an existing design doc, read the whole document before rewriting.

2. Identify the semantic core.
   - Extract the concepts, workflows, contracts, invariants, and behavioral guarantees that should survive across language implementations.

3. Separate semantics from implementation detail.
   - Ask of each concept: is this part of the system's cross-language intent, or is it just how one implementation currently happens to express it?

4. Decide what to elevate, defer, or discard.
   - Elevate concepts that are essential to the product or system meaning.
   - Defer concepts that should be decided in the language-specific spec layer.
   - Discard concepts that are implementation accidents.

5. Draft the design doc.
   - Write a language-agnostic artifact focused on stable intent and architecture.
   - Prefer precise prose over vague abstraction.
   - Use lightweight structured notation only when it improves clarity; do not force specialized notation if normal prose and lists are clearer.

6. Record judgment calls.
   - Document non-obvious elevations, deferrals, renamings, merges, exclusions, and normalization decisions.

7. Surface unresolved questions.
   - If important gaps remain, list them explicitly instead of guessing.

8. Apply the layer-purity check.
   - Re-read the draft and remove host-language-specific commitments that belong in later layers.

9. Apply the semantic-faithfulness check.
   - Reconcile the draft against the source material and ensure meaningful concepts were not accidentally dropped.

10. Write the final design doc to the requested output path.

11. Report the result briefly, including:
   - where the design doc was written
   - whether judgment calls were recorded
   - whether surfaced questions remain unresolved
   - the recommended next step: create the language-specific spec

## Revision mode

When revising an existing design doc:
- preserve existing semantic content unless it is clearly wrong or redundant
- restructure the document to improve clarity and pipeline usefulness
- remove language leakage and implementation accidents
- keep important prior intent even if the wording changes
- add missing judgment calls and surfaced questions if the prior version hid them

## Done conditions

The design doc is ready for the next stage when:
- it captures the core system semantics in language-agnostic form
- it separates stable intent from implementation-specific detail
- it is readable and reviewable by a human owner
- important judgment calls are visible
- genuine unknowns are surfaced explicitly
- it passes the layer-purity check
- it passes the semantic-faithfulness check
- it is specific enough to drive a language-specific spec without forcing host-language detail too early

The design doc is not ready when it only looks polished. Smooth narrative without visible judgment is a failure mode at this stage.

## Reporting template

Use a brief completion message like:

Design doc written to {path}.
Judgment calls recorded: {yes/no}.
Surfaced questions remaining: {count}.
Next step: produce the language-specific spec from this design doc.
