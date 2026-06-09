import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Shared test helpers for runtime and vizor test coverage

export const quoteShellArg = (value) => `'${String(value).replace(/'/g, `'"'"'`)}'`;

export const waitForVizorStop = async (vizor, timeoutMs = 5000, intervalMs = 25) => {
    const startedAt = Date.now();

    while (vizor.isRunning) {
        if (Date.now() - startedAt > timeoutMs) {
            throw new Error(`Timed out waiting for vizor to stop after ${timeoutMs}ms`);
        }

        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
};

export const waitFor = async (predicate, timeoutMs = 5000, intervalMs = 10) => {
    const startedAt = Date.now();

    while (!predicate()) {
        if (Date.now() - startedAt > timeoutMs) {
            throw new Error(`Timed out waiting after ${timeoutMs}ms`);
        }

        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
};

export const flushMicrotasks = async () => {
    await Promise.resolve();
    await Promise.resolve();
};

export const makeTempWorkspaceDir = async (prefix = 'agent-proc-queue-') => fs.mkdtemp(path.join(os.tmpdir(), prefix));

export const makeTempWorkspaceCopy = async (sourceDir, prefix = 'agent-proc-queue-') => {
    const workspaceDir = await makeTempWorkspaceDir(prefix);
    await fs.cp(sourceDir, workspaceDir, { recursive: true });
    return workspaceDir;
};

export const readUtf8 = (filePath) => fs.readFile(filePath, 'utf8');

export const makeMockWorker = (calls = []) => ({
    calls,
    worker: {
        async execute(config = {}) {
            calls.push(config);
            return this;
        },
    },
});
