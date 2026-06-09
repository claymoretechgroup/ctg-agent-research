# Agent Prompt Builder and Dispatch Recommendations

## Goal
Document the alpha execution model for taking the current task from the project graph, resolving an agent, building a computed prompt, executing the agent, and interpreting the result.

## Core execution model
At execution time, the orchestrator should:
1. identify the current task
2. resolve the assigned or selected agent
3. build a computed prompt from the agent profile and task/project context
4. execute the agent with that prompt
5. validate and interpret the returned result
6. use the returned result status to choose the next task via the task's transition map

## Recommended separation of concerns
The orchestrator should separate task execution payload construction, prompt rendering, agent execution, and transition handling.

Recommended internal functions or tools:
- `build_task_execution_payload(project_context, current_task, agent)`
- `render_task_execution_prompt(task_execution_payload)`
- `execute_agent(agent, prompt)`
- `validate_agent_result(result)`
- `advance_project_graph(task, result.status)`

Why:
- easier to test prompt generation independently
- easier to log and replay exact prompts
- easier to debug execution failures
- cleaner distinction between planning, execution, and transition handling

## Recommended prompt inputs
The rendered prompt should be built from the task execution payload, which itself is built from:
- agent identity
- agent role
- agent base instructions
- agent constraints
- project title and description
- current task title and description
- shared workspace path
- task context derived from project context
- required response contract

For alpha, prefer including only the current task, project summary, workspace path, and task-relevant context, not the full graph, unless additional graph context is clearly required.

## Prompt template recommendation

Example prompt shape:

```text
You are the ${agent.name} agent.

Role:
${agent.role}

Base instructions:
${agent.instructions}

Constraints:
${agent.constraints.map(x => `- ${x}`).join("\n")}

Toolsets enabled for this task:
${agent.toolsets.join(", ") || "None"}

Preloaded skills for this task:
${agent.skills.join(", ") || "None"}

Project:
- ${project.title}
- ${project.description}

Current task:
- id: ${task.id}
- title: ${task.title}
- description: ${task.description}

Workspace path:
${workspace_path}

Task context:
Recent history:
${task_context.recent_history.map(x => `- task=${x.task_id} status=${x.to_status ?? x.status}: ${x.summary}`).join("\n") || "- None"}

Same-task prior attempt:
${task_context.same_task_prior_attempt ? `- task=${task_context.same_task_prior_attempt.task_id} status=${task_context.same_task_prior_attempt.to_status ?? task_context.same_task_prior_attempt.status}: ${task_context.same_task_prior_attempt.summary}` : "- None"}

Triggering handoff:
${task_context.triggering_handoff ? `- task=${task_context.triggering_handoff.task_id} status=${task_context.triggering_handoff.to_status ?? task_context.triggering_handoff.status}: ${task_context.triggering_handoff.summary}` : "- None"}

Use `triggering_handoff` as the primary reason this task is being run now.
Use `same_task_prior_attempt` to avoid repeating the previous attempt's mistakes.
Use `recent_history` as nearby execution context, not as the primary instruction source.
If workspace state and handoff context conflict, prefer the workspace as the current material state and explain the conflict in `summary`.

Summary requirements:
- write 1-2 short sentences, not a long paragraph
- first sentence: concrete reason the returned status is correct from the current workspace/task state
- optional second sentence: only the most important handoff fact or next action
- stay concise and specific; avoid restating the full task description
- do not use meta phrases like `status is correct now`, `most important handoff fact`, or `next actor`

Operate directly against the shared workspace for this project. Read and modify files there as needed.
Return only the structured JSON result requested below.

You must respond in this JSON shape:
{
  "status": "one of task.response_contract.allowed_statuses",
  "summary": "string"
}
```

## Recommended result contract
The orchestrator should require minimal structured agent output.

Recommended alpha result shape:

```json
{
  "status": "completed",
  "summary": "Implemented feature X in the shared workspace."
}
```

### Result fields
- `status`
  - drives transition lookup on the current task
- `summary`
  - justifies the status change and serves as the primary handoff message for the next agent or human

## Why a strict result contract matters
Without a strict result contract:
- the orchestrator cannot deterministically advance the graph
- review loops become ambiguous
- retry and failure handling become inconsistent
- execution logs become hard to interpret mechanically

## Transition handling
The orchestrator should not infer next steps from freeform text.

Instead:
- read `result.status`
- look up `current_task.transitions[result.status]`
- if found, advance to that task ID or sentinel
- if not found, stop and require manual/orchestrator intervention

Example:
- `review_code` returns `needs_more_info`
- orchestrator looks up `review_code.transitions["needs_more_info"]`
- next step becomes a stakeholder follow-up path or `WAIT`, depending on the workflow

## Recommendations

### 1. Keep prompt building deterministic
Prompt construction should be a pure function of:
- agent profile
- project summary
- current task
- optional input artifacts/context

### 2. Keep execution separate from prompt generation
The same computed prompt should be loggable, testable, and replayable.

### 3. Prefer structured outputs over prose
Always require machine-readable JSON from the agent.

### 4. Avoid sending unnecessary full-graph context
For alpha, send:
- project summary
- current task
- relevant task inputs
Do not send the entire graph unless needed.

### 5. Keep status vocabulary aligned with transitions
Only statuses from the canonical lifecycle vocabulary should be used as transition keys, and each task should advertise only the subset it is allowed to emit in its result contract.

### 6. Log the computed prompt and result
Later, this maps naturally to `agent_runs.prompt` and `agent_runs.result_json` in SQLite.

### 7. Treat prompt construction as orchestrator responsibility
The agent should not decide what prompt context it receives.
The orchestrator should build and control that prompt explicitly.

## Relationship to current schema
This execution model maps cleanly to the existing SQLite design:
- computed prompt -> `agent_runs.prompt`
- structured result -> `agent_runs.result_json`
- execution logs -> `agent_runs.stdout` / `stderr`
- task advancement -> task/project status updates and history rows

## Open questions
- how much status subset derivation should happen automatically from task transitions vs explicit per-task policy
- whether `task.instructions`, `task.input`, and `task.acceptance_criteria` should become explicit graph fields now or remain derived execution context
- whether planner and assignment always stay separate passes
- whether some agent roles should receive additional graph context beyond the current task
