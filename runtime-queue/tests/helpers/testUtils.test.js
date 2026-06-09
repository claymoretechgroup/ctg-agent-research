import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { flushMicrotasks, makeMockWorker, makeTempWorkspaceCopy, makeTempWorkspaceDir, quoteShellArg, readUtf8, waitFor, waitForVizorStop } from './testUtils.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('quoteShellArg escapes single quotes for shell-safe wrapping', () => {
    assert.equal(quoteShellArg("a'b"), `'a'"'"'b'`);
});

test('makeTempWorkspaceDir creates a writable temp directory', async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-test-utils-');
    const markerPath = path.join(workspaceDir, 'marker.txt');

    await fs.writeFile(markerPath, 'ok\n', 'utf8');

    assert.equal(await readUtf8(markerPath), 'ok\n');
});

test('makeTempWorkspaceCopy clones a source tree into an isolated workspace', async () => {
    const sourceDir = await makeTempWorkspaceDir('agent-proc-queue-source-');
    const sourceFilePath = path.join(sourceDir, 'nested/value.txt');
    await fs.mkdir(path.dirname(sourceFilePath), { recursive: true });
    await fs.writeFile(sourceFilePath, 'copied\n', 'utf8');

    const workspaceDir = await makeTempWorkspaceCopy(sourceDir, 'agent-proc-queue-copy-');
    const copiedFilePath = path.join(workspaceDir, 'nested/value.txt');

    assert.equal(await readUtf8(copiedFilePath), 'copied\n');
    assert.notEqual(workspaceDir, sourceDir);
});

test('waitFor resolves when the predicate becomes true', async () => {
    let ready = false;
    setTimeout(() => {
        ready = true;
    }, 20);

    await waitFor(() => ready, 500, 5);

    assert.equal(ready, true);
});

test('waitForVizorStop resolves when a vizor-like object stops running', async () => {
    const vizor = { isRunning: true };
    setTimeout(() => {
        vizor.isRunning = false;
    }, 20);

    await waitForVizorStop(vizor, 500, 5);

    assert.equal(vizor.isRunning, false);
});

test('flushMicrotasks yields promise callbacks', async () => {
    let value = 'before';

    Promise.resolve().then(() => {
        value = 'after';
    });

    await flushMicrotasks();

    assert.equal(value, 'after');
});

test('makeMockWorker records execute calls', async () => {
    const recorder = [];
    const { worker, calls } = makeMockWorker(recorder);
    const config = { message: { status: 0 } };

    const result = await worker.execute(config);

    assert.equal(result, worker);
    assert.equal(calls, recorder);
    assert.deepEqual(calls, [config]);
});

test('readUtf8 reads utf8 file contents', async () => {
    const workspaceDir = await makeTempWorkspaceDir('agent-proc-queue-read-');
    const filePath = path.join(workspaceDir, 'value.txt');
    await fs.writeFile(filePath, 'hello\n', 'utf8');

    assert.equal(await readUtf8(filePath), 'hello\n');
});
