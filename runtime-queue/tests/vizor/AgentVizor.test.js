import test from 'node:test';
import assert from 'node:assert/strict';

import { AgentProject, AgentVizor } from '../../src/index.js';
import { makeMockWorker } from '../helpers/testUtils.js';

test('start stores the project marks the vizor running and seeds the first task', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'vizor-project' })
        .task({ description: 'First task' })
        .task({ description: 'Second task' });
    const vizor = AgentVizor.init({ worker });

    const result = await vizor.start(project);

    assert.equal(result, vizor);
    assert.equal(vizor.project, project);
    assert.equal(vizor.isRunning, true);
    assert.deepEqual(vizor.results, []);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].project, project);
    assert.equal(calls[0].message.status, AgentVizor.STATUS.READY);
    assert.deepEqual(calls[0].message.payload, project.getTask(0));
    assert.equal(typeof calls[0].onMessage, 'function');
});

test('start stops immediately when the project has no tasks', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'empty-project' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);

    assert.equal(vizor.project, project);
    assert.equal(vizor.isRunning, false);
    assert.deepEqual(vizor.results, []);
    assert.equal(calls.length, 0);
});

test('stop toggles isRunning to false', () => {
    const vizor = AgentVizor.init();

    vizor.stop();

    assert.equal(vizor.isRunning, false);
});

test('read delegates READY messages to the worker', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'ready-project' })
        .task({ description: 'First task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);

    const readyMessage = {
        status: AgentVizor.STATUS.READY,
        payload: project.getTask(0),
    };

    await vizor.read(readyMessage);

    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.status, AgentVizor.STATUS.READY);
    assert.deepEqual(calls[1].message.payload, project.getTask(0));
    assert.equal(typeof calls[1].onMessage, 'function');
});

test('read ignores messages when the vizor is not running', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'idle-project' })
        .task({ description: 'First task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.read({
        status: AgentVizor.STATUS.READY,
        payload: project.getTask(0),
    });

    assert.equal(calls.length, 0);
    assert.deepEqual(vizor.results, []);
});

test('DONE result is recorded and advances to the next task', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'done-project' })
        .task({ description: 'First task' })
        .task({ description: 'Second task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.DONE,
        payload: { stdout: 'first done' },
    });

    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.DONE,
            payload: { stdout: 'first done' },
        },
    ]);
    assert.equal(vizor.isRunning, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.status, AgentVizor.STATUS.READY);
    assert.deepEqual(calls[1].message.payload, project.getTask(1));
});

test('FAIL result is recorded and advances to the next task', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'fail-project' })
        .task({ description: 'First task' })
        .task({ description: 'Second task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.FAIL,
        payload: { reason: 'first failed' },
    });

    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.FAIL,
            payload: { reason: 'first failed' },
        },
    ]);
    assert.equal(vizor.isRunning, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.status, AgentVizor.STATUS.READY);
    assert.deepEqual(calls[1].message.payload, project.getTask(1));
});

test('ERROR result is recorded and advances to the next task', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'error-project' })
        .task({ description: 'First task' })
        .task({ description: 'Second task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.ERROR,
        payload: { error: 'first errored' },
    });

    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.ERROR,
            payload: { error: 'first errored' },
        },
    ]);
    assert.equal(vizor.isRunning, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[1].message.status, AgentVizor.STATUS.READY);
    assert.deepEqual(calls[1].message.payload, project.getTask(1));
});

test('vizor stops after the final result when no next task exists', async () => {
    const { worker } = makeMockWorker();
    const project = AgentProject.init({ name: 'final-project' })
        .task({ description: 'Only task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.DONE,
        payload: { stdout: 'only done' },
    });

    assert.equal(vizor.isRunning, false);
    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.DONE,
            payload: { stdout: 'only done' },
        },
    ]);
});

test('DONE messages are recorded but not delegated', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'done-record-project' })
        .task({ description: 'Only task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.DONE,
        payload: { stdout: 'done' },
    });

    assert.equal(calls.length, 1);
    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.DONE,
            payload: { stdout: 'done' },
        },
    ]);
});

test('FAIL messages are recorded but not delegated', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'fail-record-project' })
        .task({ description: 'Only task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.FAIL,
        payload: { reason: 'fail' },
    });

    assert.equal(calls.length, 1);
    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.FAIL,
            payload: { reason: 'fail' },
        },
    ]);
});

test('ERROR messages are recorded but not delegated', async () => {
    const { worker, calls } = makeMockWorker();
    const project = AgentProject.init({ name: 'error-record-project' })
        .task({ description: 'Only task' });
    const vizor = AgentVizor.init({ worker });

    await vizor.start(project);
    await vizor.read({
        status: AgentVizor.STATUS.ERROR,
        payload: { error: 'error' },
    });

    assert.equal(calls.length, 1);
    assert.deepEqual(vizor.results, [
        {
            status: AgentVizor.STATUS.ERROR,
            payload: { error: 'error' },
        },
    ]);
});
