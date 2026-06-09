import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';
import { makeTempWorkspaceDir, quoteShellArg, waitForVizorStop } from '../helpers/testUtils.js';

const pathResolutionRunnerCliPath = fileURLToPath(new URL('../helpers/pathResolutionRunnerCli.js', import.meta.url));

const makeWorker = () => AgentWorker.init({
    runnerCommand: 'node',
    onPrompt: ({ payload }) => JSON.stringify(payload),
    onRun: ({ runnerCommand, payload }) => {
        const payloadJson = JSON.stringify(payload);
        return `${runnerCommand} ${quoteShellArg(pathResolutionRunnerCliPath)} ${quoteShellArg(payloadJson)}`;
    },
});

test('relative task outputs are written under project workspaceDir', async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-paths-');
    const worker = makeWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'path-output-project',
        acceptanceCriteria: 'Write task outputs under the configured workspace.',
        workspaceDir,
    }).task({
        description: 'write output',
        outputs: ['runtime/output.json'],
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    const outputPath = path.join(workspaceDir, 'runtime/output.json');
    const outputExists = await fs.stat(outputPath).then(() => true, () => false);
    const outputContent = JSON.parse(await fs.readFile(outputPath, 'utf8'));

    assert.equal(outputExists, true);
    assert.deepEqual(outputContent.outputs, [outputPath]);
});

test('directory nested outputs resolve correctly', async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-paths-');
    const worker = makeWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'nested-output-project',
        acceptanceCriteria: 'Resolve nested output paths under the workspace.',
        workspaceDir,
    }).task({
        description: 'write nested output',
        outputs: ['runtime/nested/deep/output.json'],
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    const outputPath = path.join(workspaceDir, 'runtime/nested/deep/output.json');
    const outputContent = JSON.parse(await fs.readFile(outputPath, 'utf8'));

    assert.deepEqual(outputContent.outputs, [outputPath]);
    assert.equal(vizor.results[0].payload.stdout, outputPath);
});

test('input paths handed to later tasks are absolute runner-facing paths', async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-paths-');
    const worker = makeWorker();
    const vizor = AgentVizor.init({ worker });
    const firstOutputPath = path.join(workspaceDir, 'runtime/first-output.json');
    const secondOutputPath = path.join(workspaceDir, 'runtime/second-output.json');

    const project = AgentProject.init({
        name: 'input-resolution-project',
        acceptanceCriteria: 'Pass absolute input paths to later tasks.',
        workspaceDir,
    })
        .task({
            description: 'write first output',
            outputs: ['runtime/first-output.json'],
        })
        .task({
            description: 'consume first output',
            inputs: ['runtime/first-output.json'],
            outputs: ['runtime/second-output.json'],
        });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    const secondOutputContent = JSON.parse(await fs.readFile(secondOutputPath, 'utf8'));

    assert.deepEqual(secondOutputContent.inputs, [firstOutputPath]);
    assert.deepEqual(secondOutputContent.outputs, [secondOutputPath]);
});
