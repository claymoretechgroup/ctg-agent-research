import test from 'node:test';
import assert from 'node:assert/strict';

import { parseDocument, parseFrontmatter } from '../src/index.js';

test('parses scalar values and strips surrounding quotes', () => {
    const fm = parseFrontmatter([
        'type: Design Doc',
        'title: "API Client"',
        "description: 'one line'",
    ].join('\n'));

    assert.equal(fm.type, 'Design Doc');
    assert.equal(fm.title, 'API Client');
    assert.equal(fm.description, 'one line');
});

test('coerces booleans and numbers but leaves timestamps as strings', () => {
    const fm = parseFrontmatter([
        'deprecated: true',
        'count: 3',
        'ratio: 1.5',
        'timestamp: 2026-06-18T00:00:00Z',
    ].join('\n'));

    assert.equal(fm.deprecated, true);
    assert.equal(fm.count, 3);
    assert.equal(fm.ratio, 1.5);
    assert.equal(fm.timestamp, '2026-06-18T00:00:00Z');
});

test('parses inline lists', () => {
    const fm = parseFrontmatter('tags: [sales, orders, revenue]');
    assert.deepEqual(fm.tags, ['sales', 'orders', 'revenue']);
});

test('parses block lists', () => {
    const fm = parseFrontmatter([
        'tags:',
        '  - sales',
        '  - orders',
        'type: Reference',
    ].join('\n'));

    assert.deepEqual(fm.tags, ['sales', 'orders']);
    assert.equal(fm.type, 'Reference');
});

test('ignores comments and blank lines', () => {
    const fm = parseFrontmatter([
        '# a comment',
        '',
        'type: Review   # inline comment',
        'targets: /modules/x.md',
    ].join('\n'));

    assert.equal(fm.type, 'Review');
    assert.equal(fm.targets, '/modules/x.md');
});

test('parseDocument splits frontmatter and body', () => {
    const doc = [
        '---',
        'type: Design Doc',
        'derived_from: /briefs/x.md',
        '---',
        '',
        '# Body',
        'See [brief](/briefs/x.md).',
    ].join('\n');

    const result = parseDocument(doc);
    assert.equal(result.ok, true);
    assert.equal(result.frontmatter.type, 'Design Doc');
    assert.match(result.body, /# Body/);
});

test('parseDocument reports missing frontmatter for reserved files', () => {
    const result = parseDocument('# Index\n\n* [thing](thing.md)\n');
    assert.equal(result.ok, false);
    assert.equal(result.frontmatter, null);
    assert.match(result.body, /# Index/);
});

test('parseDocument reports an unterminated frontmatter block', () => {
    const result = parseDocument('---\ntype: Design Doc\nno closing fence\n');
    assert.equal(result.ok, false);
    assert.equal(result.error, 'unterminated frontmatter block');
});
