# Alpha Roadmap to Beta

## Purpose
This document defines the practical path from the current alpha orchestrator to a credible beta milestone.

It is not a generic wishlist.
It is a proof roadmap for answering one question:

- has this system been validated broadly enough that we can call it beta without overstating what it can do?

## Current position
The alpha has already crossed the most important single-project proof point.

What has been demonstrated:
- planner produces usable structural IR
- stakeholder approval remains separate from execution
- assignment is a distinct post-approval pass
- sequential execution runs against a shared workspace
- runtime state and recovery semantics exist
- review semantics are enforced by the orchestrator, not only by prompt wording
- a substantial real Hermes-backed code project completed end-to-end
- the CTG JS API client validation path completed with a real review -> revise -> review loop
- the hardened CTG validation run finished cleanly with:
  - natural completion
  - final `project_status = completed`
  - `active_run = null`
  - `pending_user_action = null`
  - generated workspace tests passing

This means the project is no longer in the “architecturally plausible only” phase.
It has been proven on at least one substantial code-project workflow.

## Why we are not calling it beta yet
One substantial success is enough to validate the alpha model.
It is not enough to validate product breadth.

Before calling this beta, we still need broader evidence across:
- more than one code-project shape
- more than one workflow family
- non-code workflow coverage
- failure/recovery behavior outside the already-proven CTG path
- human-usable review, pause, and recovery behavior across multiple project types

The current question is no longer:
- can the orchestrator work at all?

The current question is:
- how wide is the envelope in which it works reliably enough to expose as beta?

## Beta goal
Beta should mean:
- the orchestrator has a stable enough execution model to use on real bounded projects
- the planner / assignment / execution / review model holds across multiple project shapes
- failure handling and recovery are understandable and durable
- the system is useful beyond a single hand-shaped code pipeline
- remaining issues are mostly robustness, polish, persistence, and ergonomics rather than foundational uncertainty about the workflow model

## Beta entry criteria
The project should be considered beta-ready only when all of the following are true.

### 1. Code-project breadth
We should complete multiple successful code-project validations beyond CTG.

Minimum target:
- 3 successful code-project runs total
- at least 2 materially different code-project shapes beyond the CTG client
- at least 2 language contexts if we want to preserve a language-agnostic claim

Preferred coverage dimensions:
- greenfield library/client
- small API/service
- parser/transformer/CLI utility
- change request or bugfix against an existing codebase
- project where assignment is not trivial from a single task keyword

### 2. Review/revise robustness
We should prove that review loops are not special-case luck.

Minimum target:
- at least 2 runs with meaningful review-driven rework
- at least 1 run where the reviewer catches a real defect not already pre-scripted by us
- at least 1 run where runtime semantic rules materially improve control flow correctness

### 3. Failure/recovery coverage
We should prove the runtime is durable under imperfect execution, not only clean completions.

Minimum target:
- at least 1 intentionally exercised recovery/interruption scenario beyond the already-hardened CTG path
- at least 1 malformed/failed dispatch path that becomes a durable orchestrator-visible recovery state
- clear evidence that resume/recovery behavior preserves workspace and runtime clarity

### 4. Non-code workflow coverage
We should prove that this is an orchestration system, not only a code-pipeline wrapper.

Minimum target:
- 2 successful non-code workflow runs
- at least 1 non-code workflow with stakeholder pause / WAIT / needs-more-info behavior
- at least 1 non-code workflow with revision/backtracking

Good candidate families:
- proposal writing
- research brief or synthesis memo
- policy/process doc drafting
- structured planning/document production
- content workflow with review and revision

### 5. Human-usable PM semantics
We should confirm the project-management layer is understandable to a human operator.

Minimum target:
- approval summaries are easy to inspect before execution
- task handoff summaries are actually useful to the next actor
- stakeholder pause states clearly explain what decision/input is needed
- failure states ask for the right user action
- runtime history is auditable enough to diagnose what happened without reading raw subprocess noise

### 6. Architectural stability
We should not call it beta if every new run still changes the core model.

Minimum target:
- no major redesign to planner/assignment/execution boundaries across the next validation set
- no major redesign to canonical lifecycle statuses
- no major redesign to task-context / summary / handoff semantics
- no major redesign to review-loop control flow

If new runs expose small refinements, that is normal.
If new runs expose a need to rethink the model shape, we are still in alpha.

## Recommended validation tracks
The most useful next work is organized into four parallel validation tracks.

### Track A: Additional code-project validation
Goal:
- test breadth across different code shapes, not just the CTG API-client pipeline

What to prove:
- planner decomposition quality
- assignment quality under different task wording
- execution quality in different workspace structures
- review quality beyond one project family

Suggested targets:
- small CLI utility
- small REST API/service
- parser/transformer library
- bounded bugfix/change request in an existing repo

Key success signals:
- coherent graph
- believable assignments
- generated workspace is inspectable and useful
- tests/validation pass or failures are surfaced cleanly
- review loops produce real improvements when needed

### Track B: Non-code workflow validation
Goal:
- prove the orchestration model generalizes beyond software implementation

What to prove:
- shared workspace + status + summary handoff model still works in non-code flows
- stakeholder review/pause semantics feel natural
- planner does not collapse everything into software-shaped stages when it should not

Suggested targets:
- proposal-writing workflow
- research brief with revision gate
- process/policy draft with review and requested changes

Key success signals:
- task boundaries make sense for the domain
- summaries carry actionable handoff context
- WAIT/review states are meaningful, not awkward artifacts of the code pipeline
- outputs are useful enough for human review

### Track C: Runtime hardening and failure behavior
Goal:
- verify durable behavior under imperfect runs

What to prove:
- timeout, malformed output, interruption, and recovery semantics hold under broader conditions
- user-facing recovery behavior remains understandable
- workspace preservation is good enough for resumed work

Suggested exercises:
- force a timeout on a bounded task
- inject malformed agent output in a fixture-backed path
- simulate startup recovery with orphaned `active_run`
- validate resume after partial workspace mutation

Key success signals:
- project status lands in a correct durable state
- `pending_user_action` is populated when needed
- history remains coherent
- recovery does not destroy useful partial progress

### Track D: Beta persistence planning
Goal:
- begin persistence work only after the validation envelope is clearer

What to prove:
- the current runtime state model can be mapped into SQLite cleanly
- persistence work preserves orchestration semantics rather than reshaping them accidentally

Scope of this track:
- runtime-state-to-SQLite mapping design
- table/record strategy for active runs, history, run log, pending user action, and task/project lifecycle state
- projection model where chat/UI reflects canonical persisted state

Important constraint:
- this track should follow proof from Tracks A-C, not preempt them

## Proposed beta gate
A practical beta gate would be:

Required:
- 3 successful code-project runs total
- at least 1 code run beyond CTG with a meaningful review/revise loop
- at least 1 exercised failure/recovery scenario beyond the original CTG proof
- 2 successful non-code workflow runs
- at least 1 non-code run with stakeholder WAIT/revision behavior
- no major architecture changes discovered during those runs

Strongly preferred:
- 2 languages represented across successful code runs
- at least 1 existing-codebase change task, not only greenfield generation
- at least 1 non-code workflow that feels production-useful rather than toy/demo quality

If we hit the required gate cleanly, “beta” becomes credible.
If we hit only part of it, we should stay honest and keep calling it alpha.

## Candidate next validations
These are the most likely high-value next validations.
They are placeholders for now and should be updated once we discuss actual project ideas.

### Code candidates
1. Small CLI or parser utility
- good for testing bounded greenfield implementation with clear artifacts and validation

2. Small API/service project
- good for testing multi-file implementation, validation behavior, and review quality on a different shape than a client library

3. Existing-codebase bugfix/change task
- good for testing whether the planner/executor can operate against pre-existing structure rather than starting from an empty workspace

### Non-code candidates
1. Proposal-writing workflow
- good first non-code target because it has natural draft -> review -> revise semantics

2. Research/synthesis brief
- good for testing structured handoffs and stakeholder checkpoints without code-specific validation

3. Policy/process document workflow
- good for testing review rigor, revision cycles, and approval semantics

## Recommended order of work
1. Pick the next 2-3 validation targets
   - at least 1 code target
   - at least 1 non-code target
   - ideally 1 target that stresses recovery/failure handling

2. Define success criteria for each target before running it
   - what counts as success
   - what counts as acceptable failure
   - what would force architecture reconsideration

3. Run the targets with minimal new architecture churn
   - prefer proof over speculative redesign

4. Record what each run proved
   - planner quality
   - assignment quality
   - execution quality
   - handoff quality
   - review quality
   - failure/recovery behavior

5. Reassess beta readiness only after the matrix has at least partial breadth

## What this document is not saying
This document is not saying:
- persistence should wait forever
- every imaginable workflow must be proven before beta
- the current alpha is weak

It is saying:
- alpha has already proven the core model on one substantial real code project
- beta should require breadth, not just one deep success
- the next highest-value work is targeted validation, not broad architectural reinvention

## Immediate next step
Use this document as the selection rubric for the next validation candidates.

The next conversation should answer:
- which code idea projects best expand coverage beyond CTG?
- which non-code workflows best test whether the orchestrator generalizes?
- which of those should we run first to maximize learning per unit effort?
