# Task Status Semantics for Alpha Agent Orchestrator

## Goal
Define the canonical task lifecycle statuses for alpha, what they mean, and how workflow-specific handoff semantics should be derived from task context and transitions rather than overloaded into the status words themselves.

This document is intended to clarify the distinction between:
- task lifecycle status
- task execution result
- transition routing
- stakeholder action semantics

Use this document as the source for later alignment in:
- planner/runtime contracts
- orchestrator execution rules
- SQLite persistence
- stakeholder-facing task views

## Core model
In alpha, task status should be treated as a small global lifecycle vocabulary.

Status answers:
- what state is this task in right now?

Status does not, by itself, answer:
- who must act next in every workflow
- what kind of review is being requested
- whether the next step is revise, approve, unblock, or cancel
- the full semantic meaning of a handoff in every project type

Those workflow-specific meanings should come from:
- the current task definition
- transition mappings
- assignment resolution
- summary / handoff message
- later, optional structured metadata such as review type or stakeholder action type

## Canonical alpha task statuses
The canonical alpha task lifecycle statuses are:
- `ready`
- `in_progress`
- `needs_more_info`
- `review`
- `on_hold`
- `error`
- `cancelled`
- `completed`

This set should be treated as the shared task-status vocabulary across the project-management system.

## Status definitions

### `ready`
Meaning:
- the task is eligible to begin
- the task is not currently being worked
- required prerequisites for starting this task are considered satisfied

Typical setter:
- orchestrator
- stakeholder/user
- workflow initialization or prior-task completion logic

Message requirement:
- optional
- useful when a task becomes ready due to a noteworthy handoff or manual intervention

Stakeholder action:
- no immediate stakeholder response implied

Terminal:
- no

### `in_progress`
Meaning:
- the task is currently being worked
- an agent or human has an active run or ownership window on the task

Typical setter:
- orchestrator when dispatch begins
- stakeholder/user if manually starting or resuming work

Message requirement:
- optional
- useful for audit and handoff context but not required in every case

Stakeholder action:
- no immediate stakeholder response implied

Terminal:
- no

### `needs_more_info`
Meaning:
- work cannot continue until the stakeholder provides clarification, missing information, approval, content, or a decision

Typical setter:
- agent
- orchestrator
- stakeholder/user

Message requirement:
- required
- must clearly state what information or decision is missing and why it blocks progress

Stakeholder action:
- yes
- this status should surface as an explicit request for stakeholder follow-up

Terminal:
- no

### `review`
Meaning:
- the task is awaiting review, approval, or feedback before execution should continue

Typical setter:
- agent
- orchestrator
- stakeholder/user

Message requirement:
- required
- must explain what is ready for review and what the reviewer should evaluate or decide

Stakeholder action:
- yes
- in alpha, this should generally trigger a stakeholder-facing or designated-reviewer follow-up action

Terminal:
- no

Important note:
- `review` is a lifecycle state, not a universal workflow meaning
- one workflow may interpret review as stakeholder approval
- another may interpret it as code review, QA review, or adversarial review
- that distinction should come from task/workflow design, not from the bare status word alone

### `on_hold`
Meaning:
- the task is intentionally paused and should not continue right now
- the pause does not necessarily represent a direct request for stakeholder information

Typical setter:
- stakeholder/user
- orchestrator
- agent recommendation adopted by orchestrator

Message requirement:
- required
- should state why the task is paused and, if known, what condition would allow it to resume

Stakeholder action:
- not necessarily immediate
- a stakeholder may set this status manually, but the status itself does not imply an immediate information-request workflow

Terminal:
- no

Examples:
- waiting on an external dependency
- waiting on another task or project
- temporarily deprioritized
- paused until a scheduled window
- intentionally paused by a stakeholder for timing or prioritization reasons

### `error`
Meaning:
- task execution failed or encountered a material problem that requires visibility and intervention
- the task should not silently continue from this state

Typical setter:
- agent
- orchestrator
- stakeholder/user

Message requirement:
- required
- must explain what failed, what is known about the failure, and what intervention or retry condition is needed if known

Stakeholder action:
- usually yes
- at minimum the error should be surfaced clearly; whether the next actor is the stakeholder, orchestrator, or another agent depends on workflow rules

Terminal:
- not inherently terminal
- may later transition to `ready`, `in_progress`, `on_hold`, or `cancelled` after intervention

Important note:
- `error` is preferable to a vague status like `issue`
- issues/findings/defects should normally be recorded in summaries, review outputs, or follow-up tasks rather than used as a top-level lifecycle state

### `cancelled`
Meaning:
- the task has been intentionally stopped and is no longer expected to continue

Typical setter:
- stakeholder/user
- orchestrator
- administrative policy

Message requirement:
- required
- should explain why the task was cancelled when that context is material

Stakeholder action:
- no automatic follow-up implied beyond visibility

Terminal:
- yes

### `completed`
Meaning:
- the task is done for the purposes of the current workflow step
- required output or completion condition for this task has been satisfied

Typical setter:
- agent
- orchestrator
- stakeholder/user

Message requirement:
- required
- should justify why completion is correct and provide the key handoff fact if another step follows

Stakeholder action:
- not necessarily
- any follow-up depends on the workflow and transition graph

Terminal:
- yes for the task itself
- not necessarily terminal for the project or workflow

## Stakeholder-triggering statuses
For alpha, these statuses should be treated as stakeholder-action states:
- `needs_more_info`
- `review`

Meaning:
- they should trigger explicit follow-up behavior in the stakeholder-facing layer
- they should not sit silently in the system without surfacing the required action

The exact follow-up behavior may differ by workflow.
For example:
- `review` may request approval, review comments, or validation
- `needs_more_info` may request clarification, assets, policy direction, or scope decisions

## Distinguish status from workflow semantics
Status semantics should remain global and lightweight.
Workflow semantics should remain task-relative.

In practice:
- status says what state the task is in
- task/workflow definition says what that state means operationally here
- summary provides the concrete handoff context
- transitions or orchestration rules decide what happens next

Examples:
- `review` on an implementation task may mean "ready for stakeholder code review"
- `review` on a product brief task may mean "ready for business approval"
- `review` on a validation task may mean "ready for adjudication of findings"

The status stays the same.
The operational meaning comes from the task and workflow around it.

## Recommended ownership model for status changes
A practical alpha ownership split is:

Usually orchestrator-managed:
- `ready`
- `in_progress`

May be returned or proposed during execution:
- `needs_more_info`
- `review`
- `on_hold`
- `error`
- `completed`

Usually stakeholder/admin controlled:
- `cancelled`

This is not a hard restriction yet, but it is a useful default model for alpha.

## Relationship to task execution results
Task lifecycle status is the canonical PM/system state.

A single execution run may produce an outcome that changes the task status.
For alpha, the simplest model is:
- the execution layer returns one of the canonical task statuses that the current task is allowed to emit
- the orchestrator validates that returned status against task/workflow policy
- the orchestrator writes the status change plus required summary into runtime history

Important rule:
- not every task should necessarily be allowed to emit every canonical status
- allowed emitted statuses may be constrained per task or workflow
- task-local constraints should be explicit in orchestration rules rather than assumed from the global vocabulary alone

## Relationship to transitions and handoff
Statuses should not be expected to encode every next-step rule.

Instead:
- global status vocabulary provides stable task-state language
- the current task definition and workflow determine valid next actions
- summary carries the concrete handoff message
- later, richer metadata can clarify review type or action type if needed

This means the system should be designed so that:
- status alone is not the whole handoff
- transitions are interpreted relative to the current task
- stakeholder-action states trigger user-facing follow-up behavior

## Minimal alpha documentation rules
Any contract or runtime doc using task status should align to the following rules:
- use the canonical alpha task statuses from this document
- require a message/summary for all materially meaningful status changes
- treat `review` and `needs_more_info` as stakeholder-triggering statuses
- treat `on_hold` as a paused state that does not necessarily imply an immediate information request
- treat `error` as a visible failure/problem state
- treat `cancelled` and `completed` as terminal task states
- do not rely on status alone to define universal workflow routing semantics

## Follow-on alignment work
After adopting this document, related alpha docs should be aligned to it, especially where they currently mix:
- lifecycle status
- execution result
- transition key
- project-level runtime status

The main follow-on areas are likely:
- planner contract and allowed transition-key wording
- execution-pass contract result/status wording
- runtime state examples in execution docs
- SQLite-facing task/project status mappings
- stakeholder action handling rules for `review` and `needs_more_info`

## Summary
Alpha should use a fixed, small task lifecycle vocabulary:
- `ready`
- `in_progress`
- `needs_more_info`
- `review`
- `on_hold`
- `error`
- `cancelled`
- `completed`

That vocabulary should be global.
Its operational meaning should remain workflow-relative.

So:
- statuses define task state
- tasks and transitions define what happens next
- summaries provide handoff context
- stakeholder-triggering statuses invoke explicit follow-up behavior
