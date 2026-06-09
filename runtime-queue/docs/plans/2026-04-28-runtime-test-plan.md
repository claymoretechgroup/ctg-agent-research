# Agent Proc Queue Runtime Test Plan

> For Hermes: use subagent-driven-development or direct TDD execution to implement these tests one behavior at a time.

Goal: build a complete runtime-focused test matrix for the agent-proc-queue proof of concept so we can evaluate execution semantics, context propagation, and runner outcome handling with confidence.

Architecture: keep the current split between AgentProject, AgentVizor, and AgentWorker, and add tests in layers. First cover deterministic runtime semantics with Node's built-in test runner and a mock CLI runner. Then add a smaller Hermes-backed eval layer for real runner behavior. Use ctg-js-test as the evaluation harness where useful, but keep most runtime tests as direct node:test integration tests so failures stay easy to diagnose.

Tech Stack: Node.js ESM, node:test, node:assert/strict, filesystem-backed workspace fixtures, mock CLI runner scripts, optional Hermes CLI eval tests.

---

## Test Layout

Create and use these paths:

- `tests/project/AgentProject.test.js`
- `tests/vizor/AgentVizor.test.js`
- `tests/worker/AgentWorker.test.js`
- `tests/runtime/context-between-execution.test.js` (already exists)
- `tests/runtime/lifecycle.test.js`
- `tests/runtime/message-routing.test.js`
- `tests/runtime/error-handling.test.js`
- `tests/runtime/path-resolution.test.js`
- `tests/runtime/hermes-eval.test.js` (later, optional-gated)
- `tests/helpers/mockRunnerCli.js` (already exists)
- `tests/helpers/failingRunnerCli.js`
- `tests/helpers/failStatusRunnerCli.js`
- `tests/helpers/testUtils.js`

Update `package.json` scripts as we add layers:

- `test`: node-only deterministic runtime tests
- `test:hermes`: Hermes-backed eval tests only
- `test:all`: deterministic + Hermes-gated eval tests

---

## Phase 1: AgentProject tests

### Task 1: Verify project constructor fields
Objective: prove AgentProject stores the minimal project-level execution context.

Files:
- Create: `tests/project/AgentProject.test.js`
- Test: `tests/project/AgentProject.test.js`

Test names:
- `stores name acceptanceCriteria and workspaceDir from init config`
- `starts with an empty ordered task list`

Assertions:
- `name` is preserved
- `acceptanceCriteria` is preserved as a single string
- `workspaceDir` is preserved
- `tasks` starts empty

### Task 2: Verify fluent task appending
Objective: prove tasks append in insertion order with the expected shape.

Test names:
- `task appends ordered task definitions and returns this`
- `task fills missing constraints inputs and outputs with empty arrays`
- `getTask returns the task at the requested index`

Assertions:
- insertion order is preserved
- task fields match the configured values
- relative input/output paths remain relative, not pre-resolved

### Task 3: Verify minimal edge behavior
Objective: lock down current permissive project behavior before later tightening.

Test names:
- `getTask returns undefined for an out of range index`
- `project allows tasks without instructions inputs or outputs`

---

## Phase 2: AgentVizor tests

### Task 4: Verify startup and stop lifecycle
Objective: prove Vizor run lifecycle semantics independent of a real runner.

Files:
- Create: `tests/vizor/AgentVizor.test.js`

Test names:
- `start stores the project marks the vizor running and seeds the first task`
- `start stops immediately when the project has no tasks`
- `stop toggles isRunning to false`

Assertions:
- `project` is stored
- `isRunning` transitions correctly
- empty project produces no results and stops cleanly

### Task 5: Verify READY routing
Objective: prove only READY messages delegate.

Test names:
- `read delegates READY messages to the worker`
- `read ignores messages when the vizor is not running`

Harness notes:
- use a fake worker object with an `execute` spy-like recorder
- do not use the real AgentWorker here

Assertions:
- one READY causes one worker execute call
- execute receives `message`, `project`, and `onMessage`

### Task 6: Verify result routing and advancement
Objective: prove non-ready messages are stored and drive task advancement.

Test names:
- `DONE result is recorded and advances to the next task`
- `FAIL result is recorded and advances to the next task`
- `ERROR result is recorded and advances to the next task`
- `vizor stops after the final result when no next task exists`

Assertions:
- `_results` behavior via public `results`
- next task becomes READY after each result
- final result causes stop

### Task 7: Verify no accidental re-delegation of result messages
Objective: lock in the queue semantics the user clarified.

Test names:
- `DONE messages are recorded but not delegated`
- `FAIL messages are recorded but not delegated`
- `ERROR messages are recorded but not delegated`

---

## Phase 3: AgentWorker tests

### Task 8: Verify payload construction
Objective: prove worker transforms task/project state into runner payload correctly.

Files:
- Create: `tests/worker/AgentWorker.test.js`

Test names:
- `builds runner payload from project and task context`
- `resolves relative input and output paths against workspaceDir`
- `leaves artifact paths unchanged when workspaceDir is missing`

Assertions:
- payload includes `projectName`, `acceptanceCriteria`, `workspaceDir`
- payload task fields are preserved
- artifact paths resolve to absolute paths when expected

### Task 9: Verify prompt behavior
Objective: prove prompt construction lives in Worker and remains overridable.

Test names:
- `uses the default prompt renderer when onPrompt is not provided`
- `uses onPrompt override when provided`
- `passes payload message and project into onPrompt`

### Task 10: Verify shell command generation and success path
Objective: prove worker executes the configured runner and normalizes success results.

Test names:
- `execute requires runnerCommand`
- `execute requires onRun`
- `execute requires message`
- `execute requires onMessage`
- `successful execution reports DONE with stdout stderr and shellCommand`

Harness notes:
- use helper CLI scripts invoked through `node`

### Task 11: Verify error and fail normalization
Objective: prove the worker distinguishes execution failure paths.

Test names:
- `shell execution failure reports ERROR message`
- `onPrompt throw reports ERROR message`
- `onRun throw reports ERROR message`
- `runner result status FAIL normalizes to vizor FAIL`
- `unsupported runner status causes ERROR path`

Important note:
- today the worker maps status codes with raw numeric literals
- after tests are added, consider refactoring to share a single status source

---

## Phase 4: Deterministic runtime integration tests

### Task 12: Expand lifecycle coverage
Objective: prove the end-to-end runtime behavior across common project shapes.

Files:
- Create: `tests/runtime/lifecycle.test.js`

Test names:
- `empty project stops without delegating`
- `single task project records one DONE and stops`
- `multi task project records ordered results and stops`

### Task 13: Expand message routing coverage
Objective: verify end-to-end queue semantics using the real Vizor + Worker path.

Files:
- Create: `tests/runtime/message-routing.test.js`

Test names:
- `READY task messages delegate through the worker path`
- `DONE FAIL and ERROR messages are recorded in order`
- `later tasks are only delegated after a prior result is read`

### Task 14: Expand context propagation coverage
Objective: move beyond a single handoff.

Files:
- Modify: `tests/runtime/context-between-execution.test.js`

Test names:
- `second task can consume first task artifact` (already covered)
- `third task can consume artifacts produced by multiple prior tasks`
- `missing prior artifact surfaces an ERROR result`

### Task 15: Verify path resolution end to end
Objective: prove the runtime uses the intended workspace when reading and writing artifacts.

Files:
- Create: `tests/runtime/path-resolution.test.js`

Test names:
- `relative task outputs are written under project workspaceDir`
- `directory nested outputs resolve correctly`
- `input paths handed to later tasks are absolute runner-facing paths`

### Task 16: Verify deterministic error handling
Objective: prove execution failures stay inside the message flow.

Files:
- Create: `tests/runtime/error-handling.test.js`
- Create: `tests/helpers/failingRunnerCli.js`
- Create: `tests/helpers/failStatusRunnerCli.js`

Test names:
- `runner process crash yields ERROR result`
- `explicit FAIL result is recorded as FAIL`
- `runtime continues to next task after FAIL under current semantics`
- `runtime continues to next task after ERROR under current semantics`

Note:
- if we later decide FAIL or ERROR should halt the run, these tests should be updated to reflect the new semantics explicitly

---

## Phase 5: Hermes-backed runtime eval tests

### Task 17: Add gated real-runner eval coverage
Objective: validate that the real CLI runner path behaves acceptably, separate from deterministic mock coverage.

Files:
- Create: `tests/runtime/hermes-eval.test.js`

Gating approach:
- skip unless Hermes CLI is available and an env var like `RUN_HERMES_EVAL=1` is set

Test names:
- `Hermes runner can complete a single task and return DONE`
- `Hermes runner can read a prior artifact and produce a context-aware follow-up output`
- `Hermes stdout is preserved in DONE payload`

Assertions:
- keep these tests loose and artifact-focused
- do not overfit exact wording except where the prompt explicitly constrains it

---

## Phase 6: Shared helpers

### Task 18: Add test utilities
Objective: remove duplication and make runtime tests easy to extend.

Files:
- Create: `tests/helpers/testUtils.js`

Utilities to add:
- `makeTempWorkspaceCopy(sourceDir)`
- `waitForVizorStop(vizor, timeoutMs)`
- `quoteShellArg(value)`
- `readUtf8(path)`
- `makeMockWorker(recorder)` for Vizor-only tests

---

## Execution order

Recommended implementation order:
1. `tests/project/AgentProject.test.js`
2. `tests/vizor/AgentVizor.test.js`
3. `tests/worker/AgentWorker.test.js`
4. `tests/runtime/lifecycle.test.js`
5. `tests/runtime/message-routing.test.js`
6. `tests/runtime/error-handling.test.js`
7. `tests/runtime/path-resolution.test.js`
8. expand `tests/runtime/context-between-execution.test.js`
9. `tests/runtime/hermes-eval.test.js`

---

## Verification commands

Deterministic layer:
- `npm test`

Targeted file runs during TDD:
- `node --test tests/project/AgentProject.test.js`
- `node --test tests/vizor/AgentVizor.test.js`
- `node --test tests/worker/AgentWorker.test.js`
- `node --test tests/runtime/lifecycle.test.js`

Later Hermes eval layer:
- `RUN_HERMES_EVAL=1 node --test tests/runtime/hermes-eval.test.js`

---

## Done conditions

This runtime test plan is complete when:
- deterministic tests cover project, vizor, worker, and runtime integration semantics
- context propagation is covered for success and missing-artifact cases
- DONE, FAIL, and ERROR paths are all exercised
- path resolution is verified at both worker and runtime levels
- Hermes-backed eval tests exist as a separate gated layer
- failures clearly identify whether the issue is project definition, message routing, worker execution, or end-to-end runtime behavior
