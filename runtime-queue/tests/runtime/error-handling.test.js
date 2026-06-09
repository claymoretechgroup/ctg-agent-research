import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';
import { makeTempWorkspaceDir, quoteShellArg, waitForVizorStop } from '../helpers/testUtils.js';

const failingRunnerCliPath = fileURLToPath(new URL('../helpers/failingRunnerCli.js', import.meta.url));

test('runner process crash yields ERROR result', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onRun: ({ runnerCommand }) => `${runnerCommand} ${quoteShellArg(failingRunnerCliPath)}`,
    });
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'runtime-error-project',
        acceptanceCriteria: 'Normalize runner crashes into ERROR messages.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-errors-'),
    }).task({
        description: 'crash-task',
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.ERROR);
    assert.match(vizor.results[0].payload.error, /intentional runner failure|Command failed/);
});

test('explicit FAIL result is recorded as FAIL', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'mock-runner',
        onRun: ({ payload }) => payload.task.description,
    });

    worker._runShellCommand = async () => ({
        status: 'FAIL',
        payload: {
            reason: 'intentional fail status',
        },
    });

    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'runtime-fail-project',
        acceptanceCriteria: 'Record explicit FAIL results.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-errors-'),
    }).task({
        description: 'fail-task',
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.FAIL);
    assert.equal(vizor.results[0].payload.reason, 'intentional fail status');
});

test('runtime continues to next task after FAIL under current semantics', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'mock-runner',
        onRun: ({ payload }) => payload.task.description,
    });

    worker._runShellCommand = async (shellCommand) => {
        if (shellCommand === 'first') {
            return {
                status: 'FAIL',
                payload: { marker: 'first-fail' },
            };
        }

        return {
            status: 'DONE',
            payload: { marker: `${shellCommand}-done` },
        };
    };

    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'continue-after-fail-project',
        acceptanceCriteria: 'Current semantics continue after FAIL.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-errors-'),
    })
        .task({ description: 'first' })
        .task({ description: 'second' });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.deepEqual(
        vizor.results.map((result) => result.status),
        [AgentVizor.STATUS.FAIL, AgentVizor.STATUS.DONE],
    );
    assert.deepEqual(
        vizor.results.map((result) => result.payload.marker),
        ['first-fail', 'second-done'],
    );
});

test('runtime continues to next task after ERROR under current semantics', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'mock-runner',
        onRun: ({ payload }) => payload.task.description,
    });

    worker._runShellCommand = async (shellCommand) => {
        if (shellCommand === 'first') {
            throw new Error('first-task-crash');
        }

        return {
            status: 'DONE',
            payload: { marker: `${shellCommand}-done` },
        };
    };

    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'continue-after-error-project',
        acceptanceCriteria: 'Current semantics continue after ERROR.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-errors-'),
    })
        .task({ description: 'first' })
        .task({ description: 'second' });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.deepEqual(
        vizor.results.map((result) => result.status),
        [AgentVizor.STATUS.ERROR, AgentVizor.STATUS.DONE],
    );
    assert.match(vizor.results[0].payload.error, /first-task-crash/);
    assert.equal(vizor.results[1].payload.marker, 'second-done');
});
