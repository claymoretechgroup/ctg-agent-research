import test from 'node:test';
import assert from 'node:assert/strict';
import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';
import { flushMicrotasks, makeTempWorkspaceDir, waitFor, waitForVizorStop } from '../helpers/testUtils.js';

test('READY task messages delegate through the worker path', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'mock-runner',
        onRun: ({ payload }) => payload.task.description,
    });

    worker._runShellCommand = async (shellCommand) => ({
        status: 'DONE',
        payload: {
            delegatedTask: shellCommand,
        },
    });

    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'ready-message-project',
        acceptanceCriteria: 'Delegate READY work.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-routing-'),
    }).task({
        description: 'delegate-me',
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.DONE);
    assert.equal(vizor.results[0].payload.delegatedTask, 'delegate-me');
});

test('DONE FAIL and ERROR messages are recorded in order', async () => {
    const worker = AgentWorker.init({
        runnerCommand: 'mock-runner',
        onRun: ({ payload }) => payload.task.description,
    });

    worker._runShellCommand = async (shellCommand) => ({
        status: shellCommand.toUpperCase(),
        payload: {
            marker: shellCommand,
        },
    });

    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'ordered-message-project',
        acceptanceCriteria: 'Record result messages in the same order tasks are processed.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-routing-'),
    })
        .task({ description: 'done' })
        .task({ description: 'fail' })
        .task({ description: 'error' });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.deepEqual(
        vizor.results.map((result) => result.status),
        [
            AgentVizor.STATUS.DONE,
            AgentVizor.STATUS.FAIL,
            AgentVizor.STATUS.ERROR,
        ],
    );
    assert.deepEqual(
        vizor.results.map((result) => result.payload.marker),
        ['done', 'fail', 'error'],
    );
});

test('later tasks are only delegated after a prior result is read', async () => {
    const deferredResults = [];
    const delegatedTasks = [];

    const makeDeferred = () => {
        let resolve;
        const promise = new Promise((nextResolve) => {
            resolve = nextResolve;
        });

        return { promise, resolve };
    };

    const worker = AgentWorker.init({
        runnerCommand: 'mock-runner',
        onRun: ({ payload }) => payload.task.description,
    });

    worker._runShellCommand = async (shellCommand) => {
        delegatedTasks.push(shellCommand);
        const deferred = makeDeferred();
        deferredResults.push(deferred);
        return deferred.promise;
    };

    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'sequential-delegation-project',
        acceptanceCriteria: 'Delegate the next task only after the prior result returns.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-routing-'),
    })
        .task({ description: 'first' })
        .task({ description: 'second' });

    await vizor.start(project);
    await flushMicrotasks();

    assert.deepEqual(delegatedTasks, ['first']);
    assert.deepEqual(vizor.results, []);

    deferredResults[0].resolve({
        status: 'DONE',
        payload: { marker: 'first-result' },
    });

    await waitFor(() => delegatedTasks.length === 2);

    assert.deepEqual(delegatedTasks, ['first', 'second']);
    assert.deepEqual(
        vizor.results.map((result) => result.payload.marker),
        ['first-result'],
    );

    deferredResults[1].resolve({
        status: 'DONE',
        payload: { marker: 'second-result' },
    });

    await waitForVizorStop(vizor);

    assert.equal(vizor.isRunning, false);
    assert.deepEqual(
        vizor.results.map((result) => result.payload.marker),
        ['first-result', 'second-result'],
    );
});
