// Dependencies:
// node builtins only. Run: node scripts/bundleFromReferenceRun.js [runDir] [outDir]
//
// A concrete OKF *producer*: maps a captured orchestrator run
// (assigned-graph.json + execution-result.json + workspace docs) into a
// conformant OKF memory bundle, then validates the result with the Tier-1
// validator.
//
// The mapping is the point: the execution graph's artifact dependency
// edges (input_artifact_ref -> producing task's output) become OKF
// `derived_from` provenance links, and the review task's transition keys
// become review `verdict` values. The two graphs share provenance
// structure while staying separate artifacts.

import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadBundle } from '../src/loadBundle.js';
import OkfMemoryValidator from '../src/OkfMemoryValidator.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const RUN_DIR = process.argv[2]
    ?? `${HERE}/../../orchestrator/reference-run`;
const OUT_DIR = process.argv[3]
    ?? `${HERE}/../bundles/ctg-api-client`;

// Monotonic timestamps by stage order so provenance is never "stale".
const BASE = Date.parse('2026-06-18T00:00:00Z');
const stamp = (hours) => new Date(BASE + hours * 3600_000).toISOString();

// :: STRING -> STRING
// First non-empty line of a summary, trimmed for use as a description.
const oneLine = (text) => String(text).split('\n').map((s) => s.trim()).find((s) => s !== '') ?? '';

// :: (OBJECT) -> STRING
// Renders a concept record into an OKF markdown document.
function renderConcept({ frontmatter, body }) {
    const lines = ['---'];
    for (const [key, value] of Object.entries(frontmatter)) {
        if (value === undefined || value === null) {
            continue;
        }
        if (Array.isArray(value)) {
            lines.push(`${key}: [${value.join(', ')}]`);
        } else {
            lines.push(`${key}: ${value}`);
        }
    }
    lines.push('---', '', body.trimEnd(), '');
    return lines.join('\n');
}

async function main() {
    const graph = JSON.parse(await readFile(`${RUN_DIR}/assigned-graph.json`, 'utf8'));
    const result = JSON.parse(await readFile(`${RUN_DIR}/execution-result.json`, 'utf8'));
    const history = result.runtime_state.history;
    const ws = (rel) => readFile(`${RUN_DIR}/workspace/${rel}`, 'utf8');

    // Index history by run_id so concepts can cite the real run summaries.
    const byRun = Object.fromEntries(history.map((h) => [h.run_id, h]));
    // The review task's transition keys are the verdict vocabulary.
    const reviewTask = graph.tasks.find((t) => t.id === 'review_implementation');
    const verdictVocab = Object.keys(reviewTask.transitions); // ['completed','error','needs_more_info']

    const concepts = [];
    const push = (path, frontmatter, body) => concepts.push({ path, frontmatter, body });

    // Project Brief — the run's input project description (chain root).
    push('briefs/ctg-api-client.md', {
        type: 'Project Brief',
        title: 'CTG API Client',
        description: 'Minimal, language-agnostic HTTP client specified for faithful cross-language reimplementation.',
        tags: ['api-client', 'brief'],
        timestamp: stamp(0),
        run_id: 'run_001',
    }, await ws('project.description.md'));

    // Design Doc (agnostic) — derived from the brief. Body is the real artifact.
    push('designs/ctg-api-client.generic.md', {
        type: 'Design Doc',
        title: 'CTG API Client — language-agnostic design',
        description: oneLine(byRun.run_001.summary),
        derived_from: '/briefs/ctg-api-client.md',
        produced_by: 'write_design_doc',
        run_id: 'run_001',
        tags: ['api-client', 'design'],
        timestamp: stamp(1),
    }, await ws('ctg-api-client.design.md'));

    // Specification (JavaScript) — derived from the agnostic design.
    push('designs/ctg-api-client.javascript.md', {
        type: 'Specification',
        title: 'CTG API Client — JavaScript implementation spec',
        description: oneLine(byRun.run_002.summary),
        derived_from: '/designs/ctg-api-client.generic.md',
        produced_by: 'write_language_spec',
        run_id: 'run_002',
        tags: ['api-client', 'javascript', 'spec'],
        timestamp: stamp(2),
    }, await ws('ctg-api-client.javascript.spec.md'));

    // Test Plan — knowledge over the conformance suite; resource points at the files.
    push('tests/ctg-api-client.conformance.md', {
        type: 'Test Plan',
        title: 'CTG API Client — conformance test suite',
        description: oneLine(byRun.run_003.summary),
        derived_from: '/designs/ctg-api-client.javascript.md',
        resource: 'reference-run/workspace/test/ctg-api-client.test.mjs',
        produced_by: 'write_conformance_tests',
        run_id: 'run_003',
        tags: ['api-client', 'tests'],
        timestamp: stamp(3),
    }, [
        `${byRun.run_003.summary}`,
        '',
        'Conformance suite for the [JavaScript spec](/designs/ctg-api-client.javascript.md),',
        'exercised against the [implementation](/modules/ctg-api-client.md).',
    ].join('\n'));

    // Code Module — knowledge over the produced source; resource = repo path.
    push('modules/ctg-api-client.md', {
        type: 'Code Module',
        title: 'CTG API Client — JavaScript implementation',
        description: oneLine(byRun.run_007.summary),
        derived_from: '/designs/ctg-api-client.javascript.md',
        resource: 'reference-run/workspace/src/ctg-api-client.js',
        produced_by: 'implement_client',
        run_id: 'run_007',
        tags: ['api-client', 'javascript', 'implementation'],
        timestamp: stamp(4),
    }, [
        `${byRun.run_004.summary}`,
        '',
        `**Revision (run_007):** ${byRun.run_007.summary}`,
        '',
        'Realizes the [JavaScript spec](/designs/ctg-api-client.javascript.md);',
        'validated by the [conformance suite](/tests/ctg-api-client.conformance.md).',
    ].join('\n'));

    // Review r1 — the bounce. Verdict reuses the real transition key `error`.
    push('reviews/ctg-api-client.r1.md', {
        type: 'Review',
        title: 'Review — CTG API Client (round 1)',
        description: 'Blocking conformance/safety issue found in maxResponseBytes enforcement.',
        targets: '/modules/ctg-api-client.md',
        verdict: 'error',
        produced_by: 'review_implementation',
        run_id: 'run_006',
        tags: ['api-client', 'review'],
        timestamp: stamp(5),
    }, byRun.run_006.summary);

    // Review r2 — approval. Verdict = `completed` (the END-bound transition key).
    push('reviews/ctg-api-client.r2.md', {
        type: 'Review',
        title: 'Review — CTG API Client (round 2)',
        description: 'No remaining blocking parity or safety drift after the maxResponseBytes fix.',
        targets: '/modules/ctg-api-client.md',
        verdict: 'completed',
        produced_by: 'review_implementation',
        run_id: 'run_009',
        tags: ['api-client', 'review'],
        timestamp: stamp(6),
    }, byRun.run_009.summary);

    // Outcome — the realized result of the completed chain.
    push('outcomes/ctg-api-client.md', {
        type: 'Outcome',
        title: 'CTG API Client — delivered',
        description: `Run ${result.final_task_id ? 'completed' : 'ended'}: a conformant JavaScript HTTP client passing the full suite.`,
        derived_from: ['/modules/ctg-api-client.md', '/reviews/ctg-api-client.r2.md'],
        produced_by: result.final_task_id,
        run_id: 'run_009',
        tags: ['api-client', 'outcome'],
        timestamp: stamp(7),
    }, [
        `Project status: **${result.runtime_state.project_status}** (stop reason: \`${result.stop_reason}\`).`,
        '',
        'The [implementation](/modules/ctg-api-client.md) satisfies the',
        '[JavaScript spec](/designs/ctg-api-client.javascript.md) and passed the',
        '[conformance suite](/tests/ctg-api-client.conformance.md) after the',
        'round-1 [review](/reviews/ctg-api-client.r1.md) bounce was resolved and',
        'round-2 [review](/reviews/ctg-api-client.r2.md) approved.',
        '',
        `Verdict vocabulary shared with the execution graph: \`${verdictVocab.join('`, `')}\`.`,
    ].join('\n'));

    // Root index.md — declares the profile and lists every concept (also feeds reachability).
    const indexBody = [
        '# CTG API Client — OKF Memory Bundle',
        '',
        'Generated from `orchestrator/reference-run/` by `scripts/bundleFromReferenceRun.js`.',
        '',
        '# Concepts',
        '',
        ...concepts.map((c) => `* [${c.frontmatter.title}](/${c.path}) - ${c.frontmatter.description}`),
    ].join('\n');

    // Write the bundle fresh.
    await rm(OUT_DIR, { recursive: true, force: true });
    for (const c of concepts) {
        const abs = `${OUT_DIR}/${c.path}`;
        await mkdir(dirname(abs), { recursive: true });
        await writeFile(abs, renderConcept(c));
    }
    await writeFile(`${OUT_DIR}/index.md`, `---\nokf_memory_profile: "okf-memory.profile.v1"\n---\n\n${indexBody}\n`);

    // Validate the produced bundle.
    const loaded = await loadBundle(OUT_DIR);
    const report = OkfMemoryValidator.init().validate(loaded);

    console.log(`Wrote ${concepts.length} concepts + index.md to ${OUT_DIR}`);
    console.log(`Validation: valid=${report.valid}  errors=${report.errors.length}  warnings=${report.warnings.length}`);
    for (const f of [...report.errors, ...report.warnings]) {
        console.log(`  [${f.severity}] ${f.code} ${f.conceptId}: ${f.message}`);
    }
    console.log('byType:', JSON.stringify(report.derived.byType));
    console.log('provenance edges:', report.derived.edges.length);

    if (!report.valid) {
        process.exitCode = 1;
    }
}

main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
});
