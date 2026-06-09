import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { execSync } from 'node:child_process';

import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';
import { makeTempWorkspaceDir, quoteShellArg, waitForVizorStop } from '../helpers/testUtils.js';

const shouldRunHermesEval = process.env.RUN_HERMES_EVAL === '1';

const hasHermesCli = () => {
    try {
        execSync('command -v hermes', { stdio: 'ignore' });
        return true;
    }
    catch {
        return false;
    }
};

const hermesAvailable = hasHermesCli();
const skipHermesEval = !shouldRunHermesEval || !hermesAvailable;

const makeHermesWorker = () => AgentWorker.init({
    runnerCommand: 'hermes chat -Q --source tool',
    onRun: ({ runnerCommand, prompt }) => `${runnerCommand} -q ${quoteShellArg(prompt)}`,
});

test('Hermes runner can complete a single task and return DONE', { skip: skipHermesEval }, async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-hermes-');
    const outputPath = path.join(workspaceDir, 'runtime/hermes-single.txt');
    const worker = makeHermesWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'hermes-single-task-eval',
        acceptanceCriteria: 'Hermes can complete a single task and write the requested artifact.',
        workspaceDir,
    }).task({
        description: 'Write the exact text HELLO_FROM_HERMES to the only listed output path. Return the same exact text and nothing else.',
        instructions: 'Use the output path listed under Outputs. Create parent directories if needed. Write exactly HELLO_FROM_HERMES followed by a newline.',
        outputs: ['runtime/hermes-single.txt'],
    });

    await vizor.start(project);
    await waitForVizorStop(vizor, 60000, 100);

    const artifact = (await fs.readFile(outputPath, 'utf8')).trim();

    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.DONE);
    assert.equal(artifact, 'HELLO_FROM_HERMES');
});

test('Hermes runner can read a prior artifact and produce a context-aware follow-up output', { skip: skipHermesEval }, async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-hermes-');
    const firstOutputPath = path.join(workspaceDir, 'runtime/hermes-first.txt');
    const secondOutputPath = path.join(workspaceDir, 'runtime/hermes-second.txt');
    const worker = makeHermesWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'hermes-follow-up-eval',
        acceptanceCriteria: 'Hermes can read a prior artifact and produce a context-aware follow-up artifact.',
        workspaceDir,
    })
        .task({
            description: 'Write the exact text alpha-beta to the only listed output path.',
            instructions: 'Use the output path listed under Outputs. Write exactly alpha-beta followed by a newline.',
            outputs: ['runtime/hermes-first.txt'],
        })
        .task({
            description: 'Read the only listed input file and write a follow-up artifact to the only listed output path.',
            instructions: 'Read the input file contents, then write exactly context:alpha-beta to the output file followed by a newline.',
            inputs: ['runtime/hermes-first.txt'],
            outputs: ['runtime/hermes-second.txt'],
        });

    await vizor.start(project);
    await waitForVizorStop(vizor, 60000, 100);

    const firstArtifact = (await fs.readFile(firstOutputPath, 'utf8')).trim();
    const secondArtifact = (await fs.readFile(secondOutputPath, 'utf8')).trim();

    assert.deepEqual(
        vizor.results.map((result) => result.status),
        [AgentVizor.STATUS.DONE, AgentVizor.STATUS.DONE],
    );
    assert.equal(firstArtifact, 'alpha-beta');
    assert.equal(secondArtifact, 'context:alpha-beta');
});

test('Hermes stdout is preserved in DONE payload', { skip: skipHermesEval }, async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-hermes-');
    const worker = makeHermesWorker();
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'hermes-stdout-eval',
        acceptanceCriteria: 'Hermes stdout is preserved in the DONE payload.',
        workspaceDir,
    }).task({
        description: 'Reply with exactly STDOUT_CHECK and nothing else.',
        instructions: 'Do not write any files. Respond with exactly STDOUT_CHECK.',
    });

    await vizor.start(project);
    await waitForVizorStop(vizor, 60000, 100);

    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.DONE);
    assert.match(vizor.results[0].payload.stdout.trim(), /^STDOUT_CHECK$/);
});
