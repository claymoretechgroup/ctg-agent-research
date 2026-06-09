import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';
import { makeTempWorkspaceDir, quoteShellArg, waitForVizorStop } from '../helpers/testUtils.js';

const echoRunnerCliPath = fileURLToPath(new URL('../helpers/echoRunnerCli.js', import.meta.url));

const makeWorker = () => AgentWorker.init({
    runnerCommand: 'node',
    onPrompt: ({ payload }) => JSON.stringify(payload),
    onRun: ({ runnerCommand, payload }) => {
        const taskDescription = payload?.task?.description ?? '';
        return `${runnerCommand} ${quoteShellArg(echoRunnerCliPath)} ${quoteShellArg(taskDescription)}`;
    },
});

test('empty project stops without delegating', async () => {
    const worker = makeWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'empty-project',
        acceptanceCriteria: 'Stop cleanly when no tasks exist.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-runtime-'),
    });

    await vizor.start(project);

    assert.equal(vizor.project, project);
    assert.equal(vizor.isRunning, false);
    assert.deepEqual(vizor.results, []);
});

test('single task project records one DONE and stops', async () => {
    const worker = makeWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'single-task-project',
        acceptanceCriteria: 'Complete one task and stop.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-runtime-'),
    }).task({
        description: 'first task',
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.equal(vizor.isRunning, false);
    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.DONE);
    assert.equal(vizor.results[0].payload.stdout, 'first task');
});

test('multi task project records ordered results and stops', async () => {
    const worker = makeWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'multi-task-project',
        acceptanceCriteria: 'Complete each task in order and stop at the end.',
        workspaceDir: await makeTempWorkspaceDir('agent-proc-queue-runtime-'),
    })
        .task({ description: 'first task' })
        .task({ description: 'second task' })
        .task({ description: 'third task' });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.equal(vizor.isRunning, false);
    assert.deepEqual(
        vizor.results.map((result) => result.status),
        [
            AgentVizor.STATUS.DONE,
            AgentVizor.STATUS.DONE,
            AgentVizor.STATUS.DONE,
        ],
    );
    assert.deepEqual(
        vizor.results.map((result) => result.payload.stdout),
        ['first task', 'second task', 'third task'],
    );
});
