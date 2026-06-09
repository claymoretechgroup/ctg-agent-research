# orchestrator

The validated agentic orchestration system. It separates a run into five phases with clean boundaries between them:

**planning → plan approval → agent assignment → execution → adversarial review**

This is the work that proved the model. It was driven end to end on a real project, captured in [`reference-run/`](reference-run/).

## What is here

- **Planning** — produces a structural project-graph IR, independent of the agent registry.
  `alpha-project-graph-ir.md`, `planner-contract-alpha-project-graph-ir.md`, `semantic-validator-spec-alpha-project-graph.md`, `skills/`
- **Assignment** — resolves each step's `required_role` to a concrete agent after approval and before execution, conservatively, returning `assigned` / `unassigned` / `conflict` and respecting disabled agents.
  `assignment-pass-contract-alpha.md`, `assignment_pass.py`, `assignment-test-matrix-alpha.md`, `tests/test_assignment_pass.py`
- **Execution** — runs steps sequentially against a shared workspace with durable runtime state, status-driven transitions, `WAIT` pauses for human input, and resume-not-restart recovery.
  `execution-loop-alpha.md`, `execution-pass-contract-alpha.md`, `execution_pass.py`, `task-execution-model-alpha.md`, `task-status-semantics-alpha.md`, `tests/test_execution_pass.py`
- **Review** — a first-class adversarial gate, separate from implementation, that looks for spec drift, missed requirements, and security concerns.
  `agents/code-reviewer.*`
- **Registry and roster** — agent definitions and the registry schema.
  `agent-registry-json-schema.md`, `agents/`, `examples/`
- **[`reference-run/`](reference-run/)** — the captured end-to-end run: assigned graph, runtime state, structured execution result, and the generated workspace (design doc, spec, source, tests).

## Note

The execution and validation passes here are Python: fast, fixture-driven harnesses that proved the contracts. The runtime the model is moving toward lives in [`../runtime-queue/`](../runtime-queue/), and the architectural reasoning behind the next iteration is in [`../FINDINGS.md`](../FINDINGS.md).
