import test from 'node:test';
import assert from 'node:assert/strict';

import { MemoryGate } from '../src/index.js';

// :: ({conceptId, type, ...frontmatter}) -> CONCEPT_RECORD
function concept({ conceptId, type, body = '', ...frontmatter }) {
    return { conceptId, isIndex: false, isLog: false, body, frontmatter: { type, ...frontmatter } };
}

const validChain = () => [
    concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z', body: '[d](/designs/api.md)' }),
    concept({ conceptId: 'designs/api', type: 'Design Doc', derived_from: '/briefs/api.md', timestamp: '2026-06-02T00:00:00Z' }),
];

test('check returns passed=true for a valid bundle', () => {
    const { passed, report } = MemoryGate.init().check(validChain());
    assert.equal(passed, true);
    assert.equal(report.errors.length, 0);
});

test('check returns passed=false when an error is present', () => {
    const broken = validChain();
    broken[1].frontmatter.derived_from = '/briefs/missing.md';
    const { passed, report } = MemoryGate.init().check(broken);
    assert.equal(passed, false);
    assert.ok(report.errors.some((f) => f.code === 'REF001'));
});

test('gate lets a completed status through when the bundle is valid', async () => {
    const result = await MemoryGate.init().gate({ status: 'completed', concepts: validChain() });
    assert.equal(result.status, 'completed');
    assert.equal(result.gated, false);
});

test('gate overrides a completed status to the failure key when invalid', async () => {
    const broken = validChain();
    broken[1].frontmatter.derived_from = '/briefs/missing.md';
    const result = await MemoryGate.init().gate({ status: 'completed', concepts: broken });
    assert.equal(result.status, 'needs_more_info');
    assert.equal(result.gated, true);
});

test('gate leaves an already-failing status unchanged', async () => {
    const broken = validChain();
    broken[1].frontmatter.derived_from = '/briefs/missing.md';
    const result = await MemoryGate.init().gate({ status: 'needs_more_info', concepts: broken });
    assert.equal(result.status, 'needs_more_info');
    assert.equal(result.gated, false);
});

test('the failure transition key is configurable', async () => {
    const broken = validChain();
    broken[1].frontmatter.derived_from = '/briefs/missing.md';
    const result = await MemoryGate.init({ onFailKey: 'error' }).gate({ status: 'completed', concepts: broken });
    assert.equal(result.status, 'error');
    assert.equal(result.gated, true);
});
