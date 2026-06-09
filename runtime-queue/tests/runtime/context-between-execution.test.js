import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import CTGTest from 'ctg-js-test';
import CTGTestPredicates from 'ctg-js-test/predicates';
import CTGTestResult from 'ctg-js-test/result';

import { AgentProject, AgentVizor, AgentWorker } from '../../src/index.js';
import { makeTempWorkspaceCopy, quoteShellArg, waitForVizorStop } from '../helpers/testUtils.js';

const fixtureProjectDir = fileURLToPath(new URL('../../node_modules/ctg-js-test', import.meta.url));
const mockRunnerCliPath = fileURLToPath(new URL('../helpers/mockRunnerCli.js', import.meta.url));

test('runtime carries context between sequential task executions for a ctg-js-test workspace', async () => {
    const evaluation = CTGTest.init('agent-proc runtime context evaluation')
        .stage('create isolated workspace copy', async () => {
            const workspaceDir = await makeTempWorkspaceCopy(fixtureProjectDir, 'agent-proc-queue-');
            return { workspaceDir };
        })
        .stage('configure project and runtime', (state) => {
            const workspaceDir = state.subject.workspaceDir;
            const worker = AgentWorker.init({
                runnerCommand: 'node',
                onPrompt: ({ payload }) => JSON.stringify(payload),
                onRun: ({ runnerCommand, payload }) => {
                    const payloadJson = JSON.stringify(payload);
                    return `${runnerCommand} ${quoteShellArg(mockRunnerCliPath)} ${quoteShellArg(payloadJson)}`;
                },
            });
            const vizor = AgentVizor.init({ worker });
            const project = AgentProject.init({
                name: 'ctg-js-test runtime context evaluation',
                acceptanceCriteria: 'Later tasks can consume artifacts produced by earlier tasks within the same workspace.',
                workspaceDir,
            })
                .task({
                    description: 'Summarize the target project package identity.',
                    outputs: ['runtime/package-summary.txt'],
                })
                .task({
                    description: 'Consume the prior summary artifact and produce a final context check.',
                    inputs: ['runtime/package-summary.txt'],
                    outputs: ['runtime/context-check.txt'],
                });

            return {
                workspaceDir,
                vizor,
                project,
            };
        })
        .stage('run the runtime', async (state) => {
            const { vizor, project, workspaceDir } = state.subject;
            await vizor.start(project);
            await waitForVizorStop(vizor);

            const packageSummary = await fs.readFile(path.join(workspaceDir, 'runtime/package-summary.txt'), 'utf8');
            const contextCheck = await fs.readFile(path.join(workspaceDir, 'runtime/context-check.txt'), 'utf8');

            return {
                workspaceDir,
                results: vizor.results,
                packageSummary: packageSummary.trim(),
                contextCheck: contextCheck.trim(),
            };
        })
        .assert('both tasks completed', (state) => state.subject.results.length, CTGTestPredicates.equals(2))
        .assert('no task errored or failed', (state) => state.subject.results.every((result) => result.status === AgentVizor.STATUS.DONE), CTGTestPredicates.isTrue())
        .assert('first task captured fixture package identity', (state) => state.subject.packageSummary, CTGTestPredicates.equals('ctg-js-test@2.1.0'))
        .assert('second task consumed prior task output as context', (state) => state.subject.contextCheck, CTGTestPredicates.contains('context:ctg-js-test@2.1.0'));

    const state = await evaluation.start();

    assert.equal(state.status, CTGTestResult.STATUS.PASS);
});

test('third task can consume artifacts produced by multiple prior tasks', async () => {
    const workspaceDir = await makeTempWorkspaceCopy(fixtureProjectDir, 'agent-proc-queue-');

    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: ({ payload }) => JSON.stringify(payload),
        onRun: ({ runnerCommand, payload }) => {
            const payloadJson = JSON.stringify(payload);
            return `${runnerCommand} ${quoteShellArg(mockRunnerCliPath)} ${quoteShellArg(payloadJson)}`;
        },
    });
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'ctg-js-test multi-context evaluation',
        acceptanceCriteria: 'A later task can consume multiple artifacts from prior tasks.',
        workspaceDir,
    })
        .task({
            description: 'Summarize the target project package identity.',
            outputs: ['runtime/package-summary.txt'],
        })
        .task({
            description: 'Produce the first context check from the package summary.',
            inputs: ['runtime/package-summary.txt'],
            outputs: ['runtime/context-check.txt'],
        })
        .task({
            description: 'Combine both prior artifacts into one final output.',
            inputs: ['runtime/package-summary.txt', 'runtime/context-check.txt'],
            outputs: ['runtime/combined-context.txt'],
        });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    const combinedContext = await fs.readFile(path.join(workspaceDir, 'runtime/combined-context.txt'), 'utf8');

    assert.deepEqual(
        vizor.results.map((result) => result.status),
        [AgentVizor.STATUS.DONE, AgentVizor.STATUS.DONE, AgentVizor.STATUS.DONE],
    );
    assert.match(combinedContext.trim(), /^combined:ctg-js-test@2\.1\.0\|context:ctg-js-test@2\.1\.0\|readmeLines:\d+$/);
});

test('missing prior artifact surfaces an ERROR result', async () => {
    const workspaceDir = await makeTempWorkspaceCopy(fixtureProjectDir, 'agent-proc-queue-');

    const worker = AgentWorker.init({
        runnerCommand: 'node',
        onPrompt: ({ payload }) => JSON.stringify(payload),
        onRun: ({ runnerCommand, payload }) => {
            const payloadJson = JSON.stringify(payload);
            return `${runnerCommand} ${quoteShellArg(mockRunnerCliPath)} ${quoteShellArg(payloadJson)}`;
        },
    });
    const vizor = AgentVizor.init({ worker });
    const project = AgentProject.init({
        name: 'ctg-js-test missing-artifact evaluation',
        acceptanceCriteria: 'A missing prior artifact should surface as an ERROR result.',
        workspaceDir,
    }).task({
        description: 'Attempt to consume a missing artifact.',
        inputs: ['runtime/does-not-exist.txt'],
        outputs: ['runtime/context-check.txt'],
    });

    await vizor.start(project);
    await waitForVizorStop(vizor);

    assert.equal(vizor.results.length, 1);
    assert.equal(vizor.results[0].status, AgentVizor.STATUS.ERROR);
    assert.match(vizor.results[0].payload.error, /ENOENT|no such file/i);
});
