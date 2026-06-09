# ctg-agent-research

Research into how to **specify, execute, and recover agentic workflows** so they run durably and observably in production, instead of only working while a human steers every step.

This is exploratory work. What it offers is a validated execution model, the reusable design decisions behind it, and a documented account of where the first design had to be rethought. The thinking is the deliverable, not a finished product.

## It runs end to end

The orchestrator was driven through its full `design-doc → spec → tests → implementation → review` pipeline, including `review → revise → review` loops, to generate a real open-source HTTP API client from a short project description. The captured run, with the assigned graph, runtime state, the structured execution result, and the generated source and tests, is preserved in [`orchestrator/reference-run/`](orchestrator/reference-run/). It is proof the model drives a real outcome, not just fixture success.

## Considerations

Agent demos work because a person catches every failure. Production does not allow that. This research treats the real design surface directly:

- **Durability and recovery.** Runtime state is the live source of execution truth, and a run resumes from where it failed instead of restarting.
- **Observability.** Every agent run returns a structured, logged result (status, summary, output artifacts, notes) rather than free-form prose, so a run can be inspected after the fact.
- **Permissioning and governance.** A human approval gate before execution, assignment as an explicit boundary that respects disabled agents and refuses to guess (returning `assigned`, `unassigned`, or `conflict`), and adversarial review that must pass before work is considered done.
- **Reusable architecture over one-offs.** The work is organized around a process graph meant to generalize across workflow families, not a single hard-coded pipeline.
- **A pluggable execution boundary.** The agent runner (for example Hermes or OpenClaw) sits behind a swappable interface, so the orchestration does not depend on any one backend.

## How this repository is organized

- **[`orchestrator/`](orchestrator/)** — the validated system: planner, assignment pass, execution loop, and adversarial review, with their contracts, fixtures, and tests. Includes [`reference-run/`](orchestrator/reference-run/), the end-to-end proof.
- **[`runtime-queue/`](runtime-queue/)** — the forward direction: a working Node.js prototype of the runtime as an asynchronous task queue that agents pull work from (`AgentProject`, `AgentVizor`, `AgentWorker`), with a full test suite.
- **[`FINDINGS.md`](FINDINGS.md)** — what the work taught me, including the one finding significant enough to redirect it: separating process *specification* from process *execution*.

## A note on languages

The design and contract-validation passes are in **Python** (fixture-driven, and what drove the validated reference run). The runtime is in **Node.js**, because the target is an asynchronous task queue that agents pull from. Python proved the model. The Node queue is where the runtime is headed.

## Status

Exploratory and alpha. The orchestrator's planning, assignment, execution, and review are implemented, tested, and validated end to end on a real project. The runtime queue is a working but deliberately narrow prototype (no persistence, multi-agent assignment, or queue service yet). The generalized, domain-independent process model is the open frontier, described in [`FINDINGS.md`](FINDINGS.md).
