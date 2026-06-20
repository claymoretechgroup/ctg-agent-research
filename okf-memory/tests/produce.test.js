import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { produceConcept } from '../src/produce.js';
import { parseDocument } from '../src/frontmatter.js';
import { loadBundle } from '../src/loadBundle.js';
import OkfMemoryValidator from '../src/OkfMemoryValidator.js';

async function withTempDir(fn) {
    const dir = await mkdtemp(join(tmpdir(), 'okf-produce-'));
    try {
        return await fn(dir);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

test('produceConcept writes a parseable concept with frontmatter and body', async () => {
    await withTempDir(async (dir) => {
        const path = await produceConcept(dir, {
            conceptId: 'designs/demo',
            type: 'Design Doc',
            title: 'Demo design',
            description: 'A demo.',
            derivedFrom: '/briefs/demo.md',
            tags: ['demo', 'design'],
            timestamp: '2026-06-19T00:00:00Z',
            body: '# Body\nDerived from the brief.',
        });

        const parsed = parseDocument(await readFile(path, 'utf8'));
        assert.equal(parsed.ok, true);
        assert.equal(parsed.frontmatter.type, 'Design Doc');
        assert.equal(parsed.frontmatter.derived_from, '/briefs/demo.md');
        assert.deepEqual(parsed.frontmatter.tags, ['demo', 'design']);
        assert.match(parsed.body, /Derived from the brief\./);
    });
});

test('produceConcept omits empty optional fields', async () => {
    await withTempDir(async (dir) => {
        const path = await produceConcept(dir, {
            conceptId: 'briefs/demo',
            type: 'Project Brief',
            description: 'Root.',
            timestamp: '2026-06-19T00:00:00Z',
            body: 'Root concept.',
        });

        const text = await readFile(path, 'utf8');
        assert.doesNotMatch(text, /derived_from:/);
        assert.doesNotMatch(text, /resource:/);
    });
});

test('produceConcept can read its body from a file', async () => {
    await withTempDir(async (dir) => {
        const bodyFile = join(dir, 'source.md');
        await writeFile(bodyFile, '# From file\nReal artifact body.');
        const path = await produceConcept(dir, {
            conceptId: 'designs/from-file',
            type: 'Design Doc',
            derivedFrom: 'briefs/demo',
            timestamp: '2026-06-19T00:00:00Z',
            bodyFile,
        });
        const parsed = parseDocument(await readFile(path, 'utf8'));
        assert.match(parsed.body, /Real artifact body\./);
    });
});

test('a bundle built only via produceConcept validates clean', async () => {
    await withTempDir(async (dir) => {
        await produceConcept(dir, { conceptId: 'briefs/demo', type: 'Project Brief', timestamp: '2026-06-19T00:00:00Z', body: 'Root. See [design](/designs/demo.md).' });
        await produceConcept(dir, { conceptId: 'designs/demo', type: 'Design Doc', derivedFrom: '/briefs/demo.md', timestamp: '2026-06-19T01:00:00Z', body: 'From [brief](/briefs/demo.md).' });

        const report = OkfMemoryValidator.init().validate(await loadBundle(dir));
        assert.equal(report.valid, true);
        assert.deepEqual(report.errors, []);
    });
});

test('produceConcept rejects a spec missing required fields', async () => {
    await withTempDir(async (dir) => {
        await assert.rejects(() => produceConcept(dir, { type: 'Design Doc' }), /conceptId and type/);
    });
});
