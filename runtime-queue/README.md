# runtime-queue

A minimal Node.js prototype of the runtime as an **asynchronous task queue that agents pull work from**. This is the forward direction for execution: the orchestrator (see [`../orchestrator/`](../orchestrator/)) proved the model in Python, and this is where the runtime is being rebuilt.

This prototype intentionally focuses only on runtime task execution. It does not yet try to model reusable process graphs, agent assignment, persistence, or polling workers. The npm package is still named `agent-proc-queue` for historical reasons.

## Current conceptual model

### AgentProject
AgentProject is the concrete project definition for the proof of concept.

It should provide a fluent interface for defining tasks.

Project-level fields should stay minimal:
- name
- acceptanceCriteria as a project-level success statement for the full run
- workspaceDir as an absolute directory for all project artifact reads/writes
- tasks as an ordered list

Each task should capture:
- description
- instructions
- constraints
- inputs as an array of relative artifact paths
- outputs as an array of relative artifact paths

For this proof of concept, task order is simply the order tasks are added to the project.
Relative task artifact paths are resolved from `workspaceDir`.

### AgentVizor
AgentVizor owns runtime task flow for an AgentProject.

Responsibilities:
- store the AgentProject for the run
- keep track of whether the queue is running
- keep track of the current task index
- read the first ready message on start
- read incoming messages from the runtime flow
- check `message.status` to decide whether the message should trigger delegation or be stored as a result
- receive result messages back from AgentWorker
- append results to `_results`
- advance to the next task
- stop when there is no next task

### AgentWorker
AgentWorker is the local integration/wrapper class.

Responsibilities:
- receive a `READY` task message from AgentVizor
- prepare the prompt or delegation payload
- resolve task artifact paths against `workspaceDir` and pass full paths to the agent runner
- call the configured CLI agent runner asynchronously
- use `runnerCommand` as the base CLI invocation
- use `onPrompt(...)` to turn the delegated execution context into the prompt string
- use `onRun(...)` to turn the command and prompt into the final shell command string
- send a result message back to AgentVizor through the provided callback
- convert runner exceptions into `ERROR` messages

AgentWorker is the authority for turning task work into backend-specific execution.

### agent runner
The agent runner is the real external execution backend.

Examples:
- Hermes
- OpenClaw

The term "agent runner" refers to the actual backend, not to a local wrapper class in this repo.

## Execution model

For this proof of concept:
- there is no separate queue service
- there is no polling worker
- work is passed directly from AgentVizor to AgentWorker
- everything in the queue is a message shaped like `{status, payload}`
- a `READY` message carries a task payload
- a `DONE|FAIL|ERROR` message carries a result payload
- `start()` should read the first `READY` message from the project
- `read(message)` should be the public message-processing entrypoint
- only `READY` messages should be delegated
- result messages should be recorded and used to advance to the next task
- AgentWorker should invoke the configured CLI runner without blocking queue progress
- AgentWorker should report completion back through a callback into AgentVizor
- delegation should pass full resolved artifact paths to the agent runner so the correct files are read and written

## Worker runner config

AgentWorker constructor config should now include:
- `runnerCommand`: the base CLI command, potentially including fixed flags
- `onPrompt`: callback receiving `{payload, message, project}` and returning the prompt string
- `onRun`: callback receiving `{runnerCommand, prompt, payload, message, project}` and returning the final shell command string to execute

`workspaceDir` should come from the current project execution context rather than static worker config.

## Task result semantics

Task results currently use:
- `status`
- `payload`

Current status semantics:
- `READY`: work is available to be executed
- `DONE`: work executed and achieved the intended outcome
- `FAIL`: work executed, but the intended outcome was not achieved
- `ERROR`: work did not execute cleanly enough to produce a valid outcome

For the current split:
- `READY` is a Vizor-side delegation signal
- `DONE`, `FAIL`, and `ERROR` are Worker-to-Vizor result statuses
- messages should be shaped like `{status, payload}`

## Responsibility boundary

AgentVizor answers:
- what task is current?
- what is the next task?
- when is the run finished?

AgentWorker answers:
- how do I turn this task into a CLI agent runner invocation?
- how do I report the eventual result back into Vizor?

The agent runner answers:
- what happens when the backend is actually invoked?

## Deliberately out of scope for now

- reusable process graphs
- assignment of tasks to distinct agents
- persistence/database design
- claim-based worker execution
- concrete message transport design

## Minimal POC schema recommendation

For this proof of concept, AgentProject likely only needs:
- `name`
- `acceptanceCriteria`
- `workspaceDir`
- `tasks[]`

And each task likely only needs:
- `description`
- `instructions`
- `constraints[]`
- `inputs[]`
- `outputs[]`

Beyond that, I do not think more project-graph schema is necessary yet for this POC.
