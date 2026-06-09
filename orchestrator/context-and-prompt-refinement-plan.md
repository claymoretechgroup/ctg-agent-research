# Context and Prompt Refinement Plan

## Goal
Define the next high-leverage step after stabilizing the alpha execution runner.

## Recommendation
Do not spend the next iteration primarily on adding more generic execution tests.

The runner is already in a good alpha state:
- assignment is implemented and tested
- execution is implemented and tested
- deterministic multi-step execution smoke exists
- broader recent-trail `task_context` policy is committed

The next likely failure mode is not transition mechanics.
It is weak agent behavior caused by under-structured handoff context and under-specified prompt semantics.

So the recommended next step is:
1. make `task_context` more semantically structured
2. make the rendered prompt explicitly tell the agent how to use that structure
3. add tests around that chosen policy

## Why this is the highest-leverage next move
Right now the execution runner passes a bounded history list.
That is better than the earlier narrow policy, but it still leaves too much interpretation to the agent.

Current limitation:
- the prompt receives a flat sequence of prior history entries
- review feedback, same-task prior attempts, blockers, and general recent trail are all mixed together
- the prompt does not explicitly prioritize what the agent should act on first

Expected consequence:
- agents may notice the wrong history item
- revise tasks may underweight the triggering review feedback
- summaries may become generic because the prompt does not strongly define the handoff semantics

## Recommended concrete refinement
Keep the full project context canonical.
Keep `task_context` as a prompt-ready derived subset.
But make that subset more explicit.

Recommended alpha shape:

```json
{
  "task_context": {
    "recent_history": [
      {
        "task_id": "implement",
        "status": "completed",
        "summary": "Implemented the initial endpoint and tests."
      }
    ],
    "same_task_prior_attempt": {
      "task_id": "implement",
      "status": "completed",
      "summary": "Implemented the first pass but did not handle pagination metadata."
    },
    "triggering_handoff": {
      "task_id": "review",
      "status": "changes_requested",
      "summary": "Fix SQL injection risk and add pagination metadata before approval."
    }
  }
}
```

This is still simple.
It does not introduce a complex artifact taxonomy or planner/runtime coupling.
It only makes the prompt-ready context more mechanically meaningful.

## Prompt refinement to pair with that structure
The rendered prompt should tell the agent exactly how to interpret the context.

Recommended instruction block:
- use `triggering_handoff` as the primary reason this task is being run now
- use `same_task_prior_attempt` to avoid repeating the last failed or incomplete attempt
- use `recent_history` only as nearby execution context, not as the primary instruction source
- if the workspace and `triggering_handoff` conflict, prefer the workspace as current material state and mention the conflict in `summary`
- `summary` must justify the returned `status` and describe the most important handoff fact for the next actor

## Proposed implementation order

### Step 1: Refine payload shape in `execution_pass.py`
Change `select_task_context(...)` so it returns a structured object instead of only:
- `history`

Suggested fields:
- `recent_history`
- `same_task_prior_attempt`
- `triggering_handoff`

Alpha heuristics:
- `recent_history` = bounded recent trail
- `same_task_prior_attempt` = most recent prior entry for the current task, if any
- `triggering_handoff` = most recent entry whose status plausibly caused the current task to run now, usually the immediately preceding history entry

### Step 2: Refine prompt rendering in `execution_pass.py`
Update `render_task_execution_prompt(...)` so the prompt:
- labels each context section separately
- explains agent priority across those sections
- tightens `summary` semantics

### Step 3: Update docs
Update:
- `task-execution-model-alpha.md`
- `execution-pass-contract-alpha.md`
- `agent-prompt-builder-and-dispatch.md`

Document the shift from a flat history slice to a structured prompt-ready `task_context` object.

### Step 4: Update tests and fixtures
Add or update tests so they assert:
- `task_context.recent_history` is bounded and ordered
- `task_context.same_task_prior_attempt` is included when useful
- `task_context.triggering_handoff` is surfaced for revise/review loops
- rendered prompts include the new sections and usage instructions
- fixture output remains deterministic

## What not to do yet
Do not do these in the next iteration unless the refinement above proves insufficient:
- do not move runtime state into SQLite yet
- do not add artifact taxonomy
- do not add graph-wide context to every prompt
- do not chase broad test expansion before deciding the new prompt/context contract

## Success criteria for the next iteration
The next iteration is successful if:
- `task_context` explains why the current task is running now, not just what happened recently
- revise/rework tasks receive explicit triggering feedback in a stable field
- prompts tell agents how to prioritize context sources
- tests verify the new contract deterministically

## Decision
Recommended immediate engineering focus:
- context/prompt refinement first
- targeted tests second

This keeps the alpha runner simple while improving the part most likely to affect actual task quality.