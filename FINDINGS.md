# Findings

The most useful output of this research is not the code, it is what the code taught me. One finding became significant enough to redirect the work.

## The core finding: separate process specification from process execution

The orchestrator (see [`orchestrator/`](orchestrator/)) was built treating a single system as both the thing that *specifies* a process and the thing that *executes* it. That conflation worked in the narrow domain of software projects. It would not generalize cleanly to other workflow families such as proposal writing, research synthesis, or operational workflows.

The fix is to separate the two concerns and make the process graph the explicit handoff contract between them:

- the deeper model is `intent / context → process specification → process execution → outcome`
- a project is a concrete process *instance*
- a task is an executable transformation *step*
- an outcome is the realized result
- the process graph is the contract handed from whatever specifies a process to whatever executes it

In practical terms this is the "know when to generalize versus keep something specific" decision made explicit: a documented anti-pattern (conflating specification with execution) and the architecture that avoids it.

## What carried forward

These lessons held up under a real end-to-end run and survive into any future version:

- planning and execution as separate phases
- the approved graph as the structural source of truth, runtime state as the live execution truth
- status-driven transitions, with summary and message as handoff context
- assignment as a distinct boundary, after approval and before execution
- durable recovery so a run resumes rather than restarts
- adversarial review as a first-class gate

## What is still open

- the minimal, domain-independent process-graph schema
- which parts of a process are structural versus runtime-only
- how reusable process families relate to one-off instances
- the persistence story (SQLite as the runtime source of truth)

## Where it is going

The runtime is moving toward an asynchronous task queue that agents pull work from (see [`runtime-queue/`](runtime-queue/)). That is the execution substrate the process model is being built on top of.
