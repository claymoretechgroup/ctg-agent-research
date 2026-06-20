import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { selectConcepts, retrieveFromBundle, formatConceptsForPrompt } from '../src/index.js';
import { produceConcept } from '../src/produce.js';

function concept({ conceptId, type, isIndex = false, isLog = false, ...frontmatter }) {
    return { conceptId, isIndex, isLog, body: '', frontmatter: { type, ...frontmatter } };
}

const corpus = () => [
    concept({ conceptId: 'designs/auth', type: 'Design Doc', title: 'Auth design', description: 'Token auth and sessions.', tags: ['auth', 'security'] }),
    concept({ conceptId: 'designs/ui', type: 'Design Doc', title: 'UI design', description: 'Frontend layout.', tags: ['ui', 'frontend'] }),
    concept({ conceptId: 'reviews/auth.r1', type: 'Review', title: 'Auth review', description: 'Found a token leak.', tags: ['auth', 'review'] }),
    concept({ conceptId: 'index', type: undefined, isIndex: true }),
];

test('ranks concepts by query token overlap', () => {
    const result = selectConcepts(corpus(), { query: 'fix the auth token leak', limit: 5 });
    const ids = result.map((c) => c.conceptId);
    assert.deepEqual(ids.slice(0, 2).sort(), ['designs/auth', 'reviews/auth.r1']);
    assert.ok(!ids.includes('designs/ui'), 'irrelevant concept excluded');
});

test('never returns index or log documents', () => {
    const result = selectConcepts(corpus(), { query: 'auth' });
    assert.ok(!result.some((c) => c.isIndex || c.isLog));
});

test('respects the type filter', () => {
    const result = selectConcepts(corpus(), { query: 'auth', types: ['Review'] });
    assert.deepEqual(result.map((c) => c.conceptId), ['reviews/auth.r1']);
});

test('respects limit and excludeIds', () => {
    const result = selectConcepts(corpus(), { query: 'auth', limit: 1, excludeIds: ['reviews/auth.r1'] });
    assert.deepEqual(result.map((c) => c.conceptId), ['designs/auth']);
});

test('empty query returns first concepts by id, deterministically', () => {
    const result = selectConcepts(corpus(), { query: '', limit: 2 });
    assert.deepEqual(result.map((c) => c.conceptId), ['designs/auth', 'designs/ui']);
});

test('formatConceptsForPrompt renders a compact memory block', () => {
    const block = formatConceptsForPrompt(selectConcepts(corpus(), { query: 'auth', limit: 1 }));
    assert.match(block, /Relevant memory \(OKF\):/);
    assert.match(block, /\[Design Doc\] Auth design \(\/designs\/auth\.md\)/);
    assert.match(block, /Token auth and sessions\./);
});

test('formatConceptsForPrompt is empty for no concepts', () => {
    assert.equal(formatConceptsForPrompt([]), '');
});

test('retrieveFromBundle loads then selects from disk', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'okf-retrieve-'));
    try {
        await produceConcept(dir, { conceptId: 'briefs/api', type: 'Project Brief', tags: ['api', 'auth'], timestamp: '2026-06-20T00:00:00Z', body: 'Auth API brief.' });
        await produceConcept(dir, { conceptId: 'designs/ui', type: 'Design Doc', derivedFrom: 'briefs/api', tags: ['ui'], timestamp: '2026-06-20T01:00:00Z', body: 'UI.' });

        const result = await retrieveFromBundle(dir, { query: 'auth', limit: 1 });
        assert.deepEqual(result.map((c) => c.conceptId), ['briefs/api']);
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
});
