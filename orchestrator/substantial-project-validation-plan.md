# Substantial Project Validation Plan

> Before SQLite persistence work, validate the alpha orchestrator on a more substantial real project flow.

## Goal

Prove that the current alpha planner -> assignment -> execution model produces useful behavior on a non-trivial project with multiple handoffs, revision loops, and real workspace changes.

## Why this comes before SQLite

SQLite persistence is useful, but it is not the next alpha risk.
The bigger unresolved risk is behavioral validity on a project large enough to stress:
- task decomposition quality
- assignment quality
- prompt handoff quality
- review / revise loops
- canonical lifecycle status usage
- workspace-as-source-of-truth behavior

If those semantics still need adjustment, wiring SQLite first would harden the wrong runtime shape.

## Validation target

Use one substantial project that is large enough to exercise the full alpha loop, but still bounded enough to inspect manually.

A good target should have:
- 6-12 tasks
- at least one review/revise loop
- at least one stakeholder-style pause path (`needs_more_info` or `review`)
- real file creation and modification across multiple steps
- clear expected outputs in a shared workspace
- enough scope that task-context selection and summary handoffs materially matter

## Recommended first target

Use a small but real code-generation project, such as:
- language-agnostic design doc
- language-specific spec
- tests
- implementation
- review
- revise
- final review

Good candidate shapes:
- a small CLI tool
- a simple REST API with a few endpoints
- a parser / transformer utility
- a small library with a clear public contract

Avoid a toy one-file demo.
Avoid a huge open-ended app.
The target should be inspectable in one session, but substantial enough to expose weak handoffs.

## What to validate

### 1. Planner / graph quality
Check whether the planned graph is actually usable for execution:
- task boundaries are sensible
- transitions are appropriate
- task descriptions are concrete enough
- allowed statuses are tight enough per task

### 2. Assignment quality
Check whether the current assignment pass chooses believable agents for each step.

### 3. Execution behavior
Check whether real Hermes runs:
- modify the shared workspace appropriately
- use only allowed statuses
- produce useful summaries
- recover correctly through revise loops
- stop correctly at `WAIT` and `END`

### 4. Task-context / handoff quality
Check whether downstream tasks receive enough context to do good work without being drowned in history.

### 5. Review quality
Check whether review tasks actually detect meaningful gaps instead of rubber-stamping outputs.

## Validation method

For the chosen project, run three layers of validation.

### Layer A: Deterministic fixture path
Build a fixture-backed version of the project graph and expected path.
Goal: stable regression coverage for the intended control flow.

### Layer B: Real Hermes execution path
Run the same graph with the Hermes dispatcher against a fresh workspace.
Goal: observe what statuses, summaries, and file changes occur in practice.

### Layer C: Manual adjudication
Inspect the produced workspace and history manually.
Goal: judge whether the orchestration behavior is actually useful, not merely structurally valid.

## Suggested concrete deliverables

1. A new substantial-project fixture bundle
   - registry fixture
   - project graph fixture
   - runtime-state fixture
   - expected output fixture
   - workspace seed files if needed

2. A corresponding real-Hermes smoke harness
   - repeatable command or script
   - isolated temporary workspace
   - captured runtime output for review

3. A short evaluation note
   - what worked
   - where handoffs were weak
   - where statuses were surprising
   - whether planner/task design or prompt policy needs changes

## Exit criteria before SQLite work

Do not move to SQLite persistence until the substantial-project validation shows:
- the graph shape is usable without major redesign
- task-local allowed statuses feel correct in practice
- review/revise loops work on a non-trivial case
- summaries are good enough to support handoffs
- task-context structure is sufficient for downstream tasks
- the workspace really can serve as the alpha material source of truth
- the remaining issues are implementation gaps, not model-shape uncertainty

## Most likely outcomes

This validation will probably reveal one or more of:
- task descriptions need tighter execution wording
- some tasks need narrower allowed status subsets
- review tasks need stronger instructions or different task boundaries
- some workflows need an explicit stakeholder-review pause
- assignment heuristics need refinement
- certain project types need different stage templates

That is good alpha feedback and should happen before persistence hardening.

## Immediate next step

Pick one substantial project target and turn it into:
- a planned graph
- an assigned graph
- a deterministic fixture path
- a real Hermes execution run

Recommended first candidate:
- a small end-to-end code project with design -> spec -> tests -> implementation -> review -> revise -> final review.
