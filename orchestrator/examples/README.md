# Example Bundle

This directory contains executable-adjacent reference artifacts for the alpha agent orchestrator design.

Files:
- `planner-agent.json` — example planner registry entry
- `sample-project-graph.json` — example alpha project graph for the coding pipeline
- `alpha-project-graph.schema.json` — JSON Schema stub for validating graph structure
- `execution-runtime-state.schema.json` — JSON Schema for execution-pass runtime state, including recovery metadata for interrupted or failed runs
- `runtime-state.in-progress.example.json` — example runtime state with an active in-flight task attempt already persisted before dispatch completion
- `runtime-state.failed-needs-more-info.example.json` — example runtime state after an execution-layer failure has been converted into a durable orchestrator-level needs-more-info state

Repeatable fixture smoke:
- Use the fixture bundle under `fixtures/execution-multistep-alpha/` to verify the execution runner against a deterministic multi-step path.
- Command:
  `python3 execution_pass.py fixtures/execution-multistep-alpha/registry.fixture.json fixtures/execution-multistep-alpha/project-graph.fixture.json fixtures/execution-multistep-alpha/runtime-state.fixture.json fixtures/execution-multistep-alpha/responses.fixture.json --dispatcher fixture --output fixtures/execution-multistep-alpha/actual-output.fixture.json`
- Then compare `actual-output.fixture.json` to `expected-output.fixture.json`.
- The smoke covers: `design -> implement -> review -> revise -> review -> END`.

Recovery-oriented execution notes:
- `run_log` entries should be created before dispatch so an interrupted run still leaves a durable attempt record.
- `active_run` indicates a task attempt that was in flight when the runtime state was last persisted.
- A resumed runner should not silently continue an old `active_run`; it should convert the orphaned attempt into a system-generated failure record first.
- `pending_user_action` is the orchestrator-owned handoff surface when an execution-layer failure requires user intervention.
- System failures should be represented with a synthetic result object instead of relying on the agent to return a valid JSON `error` payload.

Notes:
- These schemas validate structure only.
- Additional semantic validation is still needed for:
  - unique task IDs
  - transition targets referring to existing task IDs
  - at least one reachable terminal path
  - planner-specific coherence checks
  - cross-field runtime invariants such as `active_run.run_id` matching the last `run_log` entry when one exists
