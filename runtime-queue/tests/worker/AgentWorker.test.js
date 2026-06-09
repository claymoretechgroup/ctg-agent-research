import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';

const failingRunnerCliPath = fileURLToPath(new URL('../helpers/failingRunnerCli.js', import.meta.url));
const failStatusRunnerCliPath = fileURLToPath(new URL('../helpers/failStatusRunnerCli.js', import.meta.url));
const successRunnerCliPath = fileURLToPath(new URL('../helpers/successRunnerCli.js', import.meta.url));

const quoteShellArg = (value) => `'${String(value).replace(/'/g, `'"'"'`)}'`;

const makeProject = (workspaceDir = process.cwd()) => AgentProject.init({
    name: 'worker-project',
    acceptanceCriteria: 'Produce the expected output.',
    workspaceDir,
});

const makeTask = () => ({
    description: 'Execute the task.',
    instructions: 'Follow the instructions.',
    constraints: ['Keep it deterministic.'],
    inputs: ['inputs/source.txt'],
    outputs: ['outputs/result.txt'],
});

const makeReadyMessage = (payload = makeTask()) => ({
    status: AgentVizor.STATUS.READY,
    payload,
});

const executeWorker = async (worker, config = {}) => {
    return await new Promise((resolve) => {
        worker.execute({
            ...config,
            onMessage: resolve,
        });
    });
};

test('builds runner payload from project and task context', () => {
    const worker = AgentWorker.init();
    const project = makeProject('/tmp/worker-payload');
    const task = makeTask();

    const payload = worker._getRunnerPayload({ task, project });

    assert.equal(payload.projectName, 'worker-project');
    assert.equal(payload.acceptanceCriteria, 'Produce the expected output.');
    assert.equal(payload.workspaceDir, '/tmp/worker-payload');
    assert.deepEqual(payload.task, {
        description: 'Execute the task.',
        instructions: 'Follow the instructions.',
        constraints: ['Keep it deterministic.'],
        inputs: [path.resolve('/tmp/worker-payload', 'inputs/source.txt')],
        outputs: [path.resolve('/tmp/worker-payload', 'outputs/result.txt')],
    });
});

test('resolves relative input and output paths against workspaceDir', () => {
    const worker = AgentWorker.init();

    const resolved = worker._resolveArtifactPaths(['one.txt', 'nested/two.txt'], '/tmp/worker-paths');

    assert.deepEqual(resolved, [
        path.resolve('/tmp/worker-paths', 'one.txt'),
        path.resolve('/tmp/worker-paths', 'nested/two.txt'),
    ]);
});

test('leaves artifact paths unchanged when workspaceDir is missing', () => {
    const worker = AgentWorker.init();

    const resolved = worker._resolveArtifactPaths(['one.txt', 'nested/two.txt']);

    assert.deepEqual(resolved, ['one.txt', 'nested/two.txt']);
});

test('uses the default prompt renderer when onPrompt is not provided', () => {
    const worker = AgentWorker.init();
    const project = makeProject('/tmp/default-prompt');
    const task = makeTask();
    const payload = worker._getRunnerPayload({ task, project });

    const prompt = worker._getPrompt({
        payload,
        message: makeReadyMessage(task),
        project,
    });

    assert.equal(prompt, [
        'Project: worker-project',
        'Acceptance criteria: Produce the expected output.',
        'Task: Execute the task.',
        'Instructions: Follow the instructions.',
        `Constraints: Keep it deterministic.`,
        `Inputs: ${path.resolve('/tmp/default-prompt', 'inputs/source.txt')}`,
        `Outputs: ${path.resolve('/tmp/default-prompt', 'outputs/result.txt')}`,
    ].join('\n'));
});

test('uses onPrompt override when provided', () => {
    const worker = AgentWorker.init({
        onPrompt: () => 'custom prompt',
    });

    const prompt = worker._getPrompt({});

    assert.equal(prompt, 'custom prompt');
});

test('passes payload message and project into onPrompt', () => {
    const calls = [];
    const worker = AgentWorker.init({
        onPrompt: (config) => {
            calls.push(config);
            return 'captured prompt';
        },
    });
    const project = makeProject('/tmp/onprompt-project');
    const task = makeTask();
    const payload = worker._getRunnerPayload({ task, project });
    const message = makeReadyMessage(task);

    const prompt = worker._getPrompt({ payload, message, project });

    assert.equal(prompt, 'captured prompt');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].project, project);
    assert.equal(calls[0].message, message);
    assert.deepEqual(calls[0].payload, payload);
});

test('execute requires runnerCommand', async () => {
    const worker = AgentWorker.init({
        onRun: () => 'node -e "process.exit(0)"',
    });

    await assert.rejects(() => worker.execute({
        message: makeReadyMessage(),
        project: makeProject(),
        onMessage: () => {},
    }), /runnerCommand/);
});

test('execute requires onRun', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
    });

    await assert.rejects(() => worker.execute({
        message: makeReadyMessage(),
        project: makeProject(),
        onMessage: () => {},
    }), /onRun/);
});

test('execute requires message', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onRun: () => 'node -e "process.exit(0)"',
    });

    await assert.rejects(() => worker.execute({
        project: makeProject(),
        onMessage: () => {},
    }), /requires a message/);
});

test('execute requires onMessage', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onRun: () => 'node -e "process.exit(0)"',
    });

    await assert.rejects(() => worker.execute({
        message: makeReadyMessage(),
        project: makeProject(),
    }), /requires an onMessage callback/);
});

test('successful execution reports DONE with stdout stderr and shellCommand', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: () => 'unused prompt',
        onRun: ({ runnerCommand }) => `${runnerCommand} ${quoteShellArg(successRunnerCliPath)}`,
    });

    const result = await executeWorker(worker, {
        message: makeReadyMessage(),
        project: makeProject(),
    });

    assert.equal(result.status, AgentVizor.STATUS.DONE);
    assert.match(result.payload.shellCommand, /^node /);
    assert.equal(result.payload.stdout, 'worker success');
    assert.equal(result.payload.stderr, 'worker stderr');
});

test('shell execution failure reports ERROR message', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: () => 'unused prompt',
        onRun: ({ runnerCommand }) => `${runnerCommand} ${quoteShellArg(failingRunnerCliPath)}`,
    });

    const result = await executeWorker(worker, {
        message: makeReadyMessage(),
        project: makeProject('/tmp/worker-error'),
    });

    assert.equal(result.status, AgentVizor.STATUS.ERROR);
    assert.match(result.payload.error, /(Command failed|spawn \/bin\/sh ENOENT)/);
});

test('onPrompt throw reports ERROR message', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: () => {
            throw new Error('prompt exploded');
        },
        onRun: ({ runnerCommand }) => `${runnerCommand} -e ${quoteShellArg("process.stdout.write('should not run');")}`,
    });

    const result = await executeWorker(worker, {
        message: makeReadyMessage(),
        project: makeProject('/tmp/onprompt-throw'),
    });

    assert.equal(result.status, AgentVizor.STATUS.ERROR);
    assert.equal(result.payload.error, 'prompt exploded');
});

test('onRun throw reports ERROR message', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: () => 'unused prompt',
        onRun: () => {
            throw new Error('run exploded');
        },
    });

    const result = await executeWorker(worker, {
        message: makeReadyMessage(),
        project: makeProject('/tmp/onrun-throw'),
    });

    assert.equal(result.status, AgentVizor.STATUS.ERROR);
    assert.equal(result.payload.error, 'run exploded');
});

test('runner result status FAIL normalizes to vizor FAIL', () => {
    const worker = AgentWorker.init();

    const result = worker._getResultMessage({
        status: 'FAIL',
        payload: {
            reason: 'not done',
        },
    });

    assert.deepEqual(result, {
        status: AgentVizor.STATUS.FAIL,
        payload: {
            reason: 'not done',
        },
    });
});

test('unsupported runner status causes ERROR path', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: () => 'unused prompt',
        onRun: () => 'unused shell command',
    });

    worker._runShellCommand = async () => ({
        status: 'MAYBE',
        payload: {
            value: 'unknown',
        },
    });

    const result = await executeWorker(worker, {
        message: makeReadyMessage(),
        project: makeProject('/tmp/worker-unknown'),
    });

    assert.equal(result.status, AgentVizor.STATUS.ERROR);
    assert.equal(result.payload.error, 'Unsupported runner status: MAYBE');
});
