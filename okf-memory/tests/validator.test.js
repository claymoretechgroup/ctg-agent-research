import test from 'node:test';
import assert from 'node:assert/strict';

import { OkfMemoryValidator } from '../src/index.js';

// :: ({conceptId, type, body, ...frontmatter}) -> CONCEPT_RECORD
// Builds an in-memory concept record (bypassing disk) for focused tests.
function concept({ conceptId, type, body = '', isIndex = false, isLog = false, parseError, ...frontmatter }) {
    return {
        conceptId,
        isIndex,
        isLog,
        body,
        parseError,
        frontmatter: parseError ? null : { type, ...frontmatter },
    };
}

// Codes present in a report (errors + warnings).
function codes(report) {
    return [...report.errors, ...report.warnings].map((f) => f.code);
}

test('a well-formed chain passes with no errors', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z', body: 'See [design](/designs/api.md).' }),
        concept({ conceptId: 'designs/api', type: 'Design Doc', derived_from: '/briefs/api.md', timestamp: '2026-06-02T00:00:00Z', body: 'From [brief](/briefs/api.md).' }),
    ]);

    assert.equal(report.valid, true);
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.derived.byType, { 'Project Brief': 1, 'Design Doc': 1 });
    assert.deepEqual(report.derived.entryConceptIds, ['briefs/api']);
});

test('OKF002: missing type is an error', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'x', type: '' }),
    ]);

    assert.equal(report.valid, false);
    assert.ok(codes(report).includes('OKF002'));
});

test('OKF001: unparseable frontmatter is an error', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'x', parseError: 'unterminated frontmatter block' }),
    ]);

    assert.equal(report.valid, false);
    assert.ok(codes(report).includes('OKF001'));
});

test('PROF001: unknown type is a warning, not an error', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z' }),
        concept({ conceptId: 'misc/x', type: 'Mystery', timestamp: '2026-06-01T00:00:00Z', derived_from: '/briefs/api.md' }),
    ]);

    assert.equal(report.valid, true);
    assert.ok(report.warnings.some((f) => f.code === 'PROF001' && f.conceptId === 'misc/x'));
});

test('PROF002: a Review without targets is an error', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'reviews/r1', type: 'Review', timestamp: '2026-06-03T00:00:00Z' }),
    ]);

    assert.equal(report.valid, false);
    assert.ok(report.errors.some((f) => f.code === 'PROF002'));
});

test('REF001: a dangling derived_from is an error', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'designs/api', type: 'Design Doc', derived_from: '/briefs/missing.md', timestamp: '2026-06-02T00:00:00Z' }),
    ]);

    assert.equal(report.valid, false);
    assert.ok(report.errors.some((f) => f.code === 'REF001'));
});

test('REF002: a broken body link is a warning', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z', body: 'See [gone](/designs/gone.md).' }),
    ]);

    assert.equal(report.valid, true);
    assert.ok(report.warnings.some((f) => f.code === 'REF002'));
});

test('FRESH001: a concept older than its derived_from source is stale', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-10T00:00:00Z' }),
        concept({ conceptId: 'designs/api', type: 'Design Doc', derived_from: '/briefs/api.md', timestamp: '2026-06-01T00:00:00Z' }),
    ]);

    assert.ok(report.warnings.some((f) => f.code === 'FRESH001' && f.conceptId === 'designs/api'));
});

test('DUP001: two live concepts sharing a resource warn, retired ones do not', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z', body: 'a [m1](/modules/m1.md) b [m2](/modules/m2.md)' }),
        concept({ conceptId: 'modules/m1', type: 'Code Module', derived_from: '/briefs/api.md', resource: 'repo://x', timestamp: '2026-06-02T00:00:00Z' }),
        concept({ conceptId: 'modules/m2', type: 'Code Module', derived_from: '/briefs/api.md', resource: 'repo://x', timestamp: '2026-06-02T00:00:00Z' }),
    ]);

    const dup = report.warnings.filter((f) => f.code === 'DUP001');
    assert.equal(dup.length, 2);

    const reportRetired = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z', body: 'a [m1](/modules/m1.md) b [m2](/modules/m2.md)' }),
        concept({ conceptId: 'modules/m1', type: 'Code Module', derived_from: '/briefs/api.md', resource: 'repo://x', deprecated: true, timestamp: '2026-06-02T00:00:00Z' }),
        concept({ conceptId: 'modules/m2', type: 'Code Module', derived_from: '/briefs/api.md', resource: 'repo://x', timestamp: '2026-06-02T00:00:00Z' }),
    ]);

    assert.equal(reportRetired.warnings.filter((f) => f.code === 'DUP001').length, 0);
});

test('ORPH001: an unreferenced non-root concept is an orphan; root is exempt', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z' }),
        concept({ conceptId: 'designs/lonely', type: 'Design Doc', derived_from: '/briefs/api.md', timestamp: '2026-06-02T00:00:00Z' }),
    ]);

    const orphans = report.warnings.filter((f) => f.code === 'ORPH001');
    assert.equal(orphans.length, 1);
    assert.equal(orphans[0].conceptId, 'designs/lonely');
});

test('IDX001: a non-root index.md with frontmatter warns; root index is exempt', () => {
    const report = OkfMemoryValidator.init().validate([
        { conceptId: 'index', isIndex: true, frontmatter: { okf_memory_profile: 'okf-memory.profile.v1' }, body: '' },
        { conceptId: 'designs/index', isIndex: true, frontmatter: { type: 'oops' }, body: '' },
    ]);

    const idx = report.warnings.filter((f) => f.code === 'IDX001');
    assert.equal(idx.length, 1);
    assert.equal(idx[0].conceptId, 'designs/index');
});

test('reference keys accept lists and resolve each entry', () => {
    const report = OkfMemoryValidator.init().validate([
        concept({ conceptId: 'briefs/api', type: 'Project Brief', timestamp: '2026-06-01T00:00:00Z', body: '[o](/outcomes/o.md)' }),
        concept({ conceptId: 'designs/a', type: 'Design Doc', derived_from: '/briefs/api.md', timestamp: '2026-06-02T00:00:00Z' }),
        concept({ conceptId: 'outcomes/o', type: 'Outcome', derived_from: ['/briefs/api.md', '/designs/a.md', '/designs/missing.md'], timestamp: '2026-06-03T00:00:00Z' }),
    ]);

    const refErrors = report.errors.filter((f) => f.code === 'REF001');
    assert.equal(refErrors.length, 1);
    assert.match(refErrors[0].message, /designs\/missing/);
});
