# Task Execution Model for Alpha Agent Orchestrator

## Goal
Explain, in one place, how task execution works in the alpha orchestrator.

This document is the conceptual companion to:
- `execution-loop-alpha.md`
- `execution-pass-contract-alpha.md`

Use this document to answer:
- what the orchestrator actually sends to an agent
- what the agent returns
- how shared project context becomes task-specific context
- how one task hands work off to the next

## Core idea
In alpha, the orchestrator does not execute a task by handing an agent a raw database row or a single artifact.

Instead, the orchestrator:
1. owns the full project context
2. selects the current task
3. derives task-specific context from project context
4. builds a task execution payload
5. renders that payload into the agent prompt
6. runs the assigned agent against the shared workspace
7. validates the returned result
8. writes the result back into project context/history
9. advances the graph from the returned status

## Shared workspace model
Alpha uses one shared project workspace as the evolving material state of the project.

That means:
- agents read from the shared workspace
- agents write to the shared workspace
- the workspace is the canonical material result of the project while execution is in progress

Because of this, alpha does not need a typed artifact taxonomy.
The workspace already carries the changing work product.

Examples of workspace contents:
- design docs
- specs
- tests
- source code
- review feedback files if needed
- generated support files

## Project context
Project context is the orchestrator-managed runtime state for the project.

In alpha, project context is the canonical shared state for execution.
It may include:
- project title and description
- approved assigned project graph
- workspace path
- current task id
- task history
- project history
- status-change summaries/messages
- review/approval state
- orchestrator-generated runtime metadata

Important rule:
- task history lives inside project context in alpha
- later, this maps naturally to `task_history` and `project_history` in SQLite

## Task context
Task context is not separate from project context.
It is a selected subset of project context.

Definition:
- task context = the prompt-ready subset of project context that is material to the current task

The orchestrator derives task context from project context when preparing a task run.

Typical task context may include:
- `recent_history`
  - a short contiguous trail of recent status-change summaries from the active execution path
- `same_task_prior_attempt`
  - the most recent prior summary for the same task when it is being revisited
- `triggering_handoff`
  - the most recent summary that explains why this task is running now, such as review feedback, unblock context, or resumed work direction
- any user approval or intervention summary that changed execution direction when that is the triggering handoff

Important rule:
- project context is canonical runtime state
- task context is the task-specific slice of that state used for prompt construction

## Task execution schema
The task execution schema is the defined structure the orchestrator uses for task dispatch.

It is the contract shape.

In alpha, the orchestrator builds a task execution payload that conforms to this schema.

Minimum conceptual fields:
- project
- task
- assignment
- agent
- workspace_path
- task_context
- response_contract

## Task execution payload
The task execution payload is the concrete runtime object for one task run.

It is built mechanically by the orchestrator from:
- approved assigned graph
- current task
- assigned agent
- workspace path
- task context derived from project context
- result contract expectations

This payload is what the orchestrator should transform into the actual agent prompt.

So the flow is:
- project context -> task context -> task execution payload -> rendered prompt

## Prompt rendering
The orchestrator should not treat the prompt as the primary contract.
The payload is the primary contract.

Prompt rendering is a separate step that turns the task execution payload into agent-facing instructions.

That keeps the system cleaner because:
- runtime state remains structured
- prompt construction remains explicit
- dispatch logic remains auditable
- prompt format can change without changing the execution model

## Agent result
In alpha, the agent result should stay minimal.

Required fields:
- `status`
- `summary`

### status
Meaning:
- machine-usable task status update
- used for transition resolution and task lifecycle writeback

Examples:
- `completed`
- `review`
- `needs_more_info`
- `on_hold`
- `error`

Important rule:
- task statuses come from the canonical lifecycle vocabulary in `task-status-semantics-alpha.md`
- each task should expose only the subset it is allowed to emit during execution
- `ready` and `in_progress` are usually orchestrator-managed lifecycle states rather than normal agent-returned outputs
- `cancelled` is usually a stakeholder/admin action, not a normal execution result

### summary
Meaning:
- justification for why the task moved into this status
- the primary handoff message for the next agent or human

This is important.
Summary is not just a recap.
It explains why the new status is correct and what the next actor should understand.
In prompt terms, prefer a normalized shape: 1-2 short sentences, with the first sentence grounding the status in current workspace/task state and an optional second sentence carrying only the key handoff fact.
Avoid meta phrases like `status is correct now`, `most important handoff fact`, or `next actor` in the summary itself.

Examples:
- `Completed the Python spec in docs/python-spec.md.`
- `The implementation is ready for review in the workspace. Verify the SQL injection mitigation in the search endpoint.`
- `Needs more info: target deployment environment is still unspecified.`

## Control flow vs information flow
This is the key separation in the alpha model.

### Control flow
Driven by:
- `status`

The orchestrator uses `status` to resolve:
- next task id
- `END`
- `WAIT`
- failure/manual intervention conditions

### Information flow
Driven by:
- shared workspace
- `summary`
- project context / task history

The workspace carries the material work product.
The summary carries the handoff rationale.
Project context preserves those summaries as reusable execution context.

## Handoff model
One agent hands work to another through two channels:

1. workspace state
- the actual files and materials in the shared workspace

2. status-change summary
- the reason the workflow moved into its current state
- the actionable handoff message the next actor should use

Example:
1. implementer updates the workspace
2. reviewer inspects the workspace
3. reviewer returns:
   - `status = review`
   - `summary = Search endpoint changes are ready for stakeholder review. Verify the SQL injection mitigation and approve or request changes.`
4. orchestrator writes that summary into project context/history
5. orchestrator derives new task context for implementation
6. implementer receives:
   - current workspace
   - current task
   - review summary through task context

That is the alpha handoff model.

## History writeback
After every valid task execution, the orchestrator writes the result back into project context.

This history entry should preserve at least:
- task id
- prior status if known
- new status
- summary
- actor
- optional run id

Purpose:
- preserve auditability
- preserve handoff context
- let future task context be derived from prior status-change history

In alpha this is orchestrator-managed runtime state.
Later it maps naturally into SQLite history tables.

## Why this model is intentionally simple
Alpha does not need:
- artifact type classification
- separate notes fields
- a complex handoff object model
- prompt-first execution semantics

The simpler model is:
- workspace holds the material result
- project context holds shared runtime state
- task context is a derived slice of project context
- task execution payload is the dispatch object
- prompt is rendered from the payload
- agent returns `status` and `summary`
- orchestrator writes summary back into history and advances by status

## Relationship to other docs
- `execution-loop-alpha.md`
  - describes the overall runtime loop
- `execution-pass-contract-alpha.md`
  - defines the execution contract in operational detail
- `task-execution-model-alpha.md`
  - explains the conceptual model and the naming

## Recommended alpha rule of thumb
If a concept does not help answer one of these questions, it probably does not belong in the alpha execution model yet:
- what is the current task?
- what context does this agent need right now?
- what workspace is it acting on?
- why did the task change status?
- what does the orchestrator do next?
