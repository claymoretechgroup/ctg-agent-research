import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AgentProject, AgentVizor, AgentWorker, makeMemoryPrompt } from '../../src/index.js';
import { produceConcept } from '../../../okf-memory/src/index.js';

const successRunnerCliPath = fileURLToPath(new URL('../helpers/successRunnerCli.js', import.meta.url));
const quoteShellArg = (value) => `'${String(value).replace(/'/g, `'"'"'`)}'`;

async function withBundle(fn) {
    const dir = await mkdtemp(join(tmpdir(), 'okf-prompt-'));
    try {
        await produceConcept(dir, { conceptId: 'designs/auth', type: 'Design Doc', title: 'Auth design', description: 'Token auth and sessions.', tags: ['auth', 'security'], timestamp: '2026-06-20T00:00:00Z', body: 'Auth.' });
        await produceConcept(dir, { conceptId: 'designs/ui', type: 'Design Doc', title: 'UI design', description: 'Frontend layout.', tags: ['ui', 'frontend'], timestamp: '2026-06-20T01:00:00Z', body: 'UI.' });
        return await fn(dir);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

const taskPayload = (description) => ({
    payload: { projectName: 'p', acceptanceCriteria: 'ac', task: { description, instructions: '', constraints: [] } },
});

test('prepends relevant OKF memory to the base prompt', async () => {
    await withBundle(async (bundleDir) => {
        const onPrompt = makeMemoryPrompt({ bundleDir, basePrompt: () => 'BASE', limit: 1 });
        const prompt = await onPrompt(taskPayload('work on the auth token flow'));

        assert.match(prompt, /Relevant memory \(OKF\):/);
        assert.match(prompt, /Auth design \(\/designs\/auth\.md\)/);
        assert.doesNotMatch(prompt, /UI design/, 'less-relevant concept excluded by limit');
        assert.match(prompt, /BASE$/);
    });
});

test('returns the base prompt unchanged when no bundleDir is set', async () => {
    const onPrompt = makeMemoryPrompt({ basePrompt: () => 'BASE' });
    assert.equal(await onPrompt(taskPayload('anything')), 'BASE');
});

test('falls back to the base prompt when the bundle is unreadable (best effort)', async () => {
    const onPrompt = makeMemoryPrompt({ bundleDir: '/no/such/bundle/dir', basePrompt: () => 'BASE' });
    assert.equal(await onPrompt(taskPayload('auth')), 'BASE');
});

test('uses the built-in base prompt when none is supplied', async () => {
    await withBundle(async (bundleDir) => {
        const onPrompt = makeMemoryPrompt({ bundleDir, limit: 1 });
        const prompt = await onPrompt(taskPayload('auth token'));
        assert.match(prompt, /Relevant memory \(OKF\):/);
        assert.match(prompt, /Task: auth token/);
    });
});

test('AgentWorker.execute runs an async memory onPrompt end to end', async () => {
    await withBundle(async (bundleDir) => {
        let capturedPrompt = null;
        const worker = AgentWorker.init({
            runnerCommand: 'node',
            onPrompt: makeMemoryPrompt({ bundleDir, basePrompt: () => 'BASE', limit: 1 }),
            onRun: ({ runnerCommand, prompt }) => {
                capturedPrompt = prompt;
                return `${runnerCommand} ${quoteShellArg(successRunnerCliPath)}`;
            },
        });

        const result = await new Promise((resolve) => {
            worker.execute({
                message: { status: AgentVizor.STATUS.READY, payload: { task: { description: 'auth token work', instructions: '', constraints: [] } } },
                project: AgentProject.init({ name: 'p', acceptanceCriteria: 'ac', workspaceDir: '/tmp' }),
                onMessage: resolve,
            });
        });

        assert.equal(result.status, AgentVizor.STATUS.DONE);
        assert.match(capturedPrompt, /Relevant memory \(OKF\):/);
        assert.match(capturedPrompt, /Auth design/);
    });
});
