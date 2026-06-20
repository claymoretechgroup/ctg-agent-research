#!/usr/bin/env node
// Dependencies:
// ./MemoryGate.js, ./produce.js
//
// The subprocess seam: deterministic OKF operations any execution loop
// (including the Python execution pass) can shell out to.
//
//   node src/cli.js validate <bundleDir> [--json]
//       exit 0 = Tier-1 conformant, 1 = errors, 2 = usage
//
//   node src/cli.js produce <bundleDir> <specJsonPath | ->
//       writes one concept; spec JSON from a file or '-' (stdin)
//       exit 0 = written, 2 = usage/error

import MemoryGate from './MemoryGate.js';
import { produceConcept } from './produce.js';

// :: VOID -> PROMISE(STRING)
// Reads all of stdin as text.
function readStdin() {
    return new Promise((resolve, reject) => {
        let data = '';
        process.stdin.setEncoding('utf8');
        process.stdin.on('data', (chunk) => { data += chunk; });
        process.stdin.on('end', () => resolve(data));
        process.stdin.on('error', reject);
    });
}

async function runValidate(bundleDir, flags) {
    const asJson = flags.includes('--json');
    const { passed, report } = await MemoryGate.init().checkBundle(bundleDir);

    if (asJson) {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
        process.stdout.write(`okf-memory: valid=${passed} errors=${report.errors.length} warnings=${report.warnings.length}\n`);
        for (const f of [...report.errors, ...report.warnings]) {
            process.stdout.write(`  [${f.severity}] ${f.code} ${f.conceptId}: ${f.message}\n`);
        }
    }

    return passed ? 0 : 1;
}

async function runProduce(bundleDir, specArg) {
    const raw = specArg === '-' ? await readStdin() : await (await import('node:fs/promises')).readFile(specArg, 'utf8');
    const spec = JSON.parse(raw);
    const path = await produceConcept(bundleDir, spec);
    process.stdout.write(`okf-memory: produced ${path}\n`);
    return 0;
}

async function main(argv) {
    const [command, target, ...rest] = argv;

    if (command === 'validate' && target) {
        return runValidate(target, rest);
    }
    if (command === 'produce' && target && rest[0]) {
        return runProduce(target, rest[0]);
    }

    process.stderr.write(
        'usage:\n'
        + '  okf-memory validate <bundleDir> [--json]\n'
        + '  okf-memory produce <bundleDir> <specJsonPath | ->\n',
    );
    return 2;
}

main(process.argv.slice(2))
    .then((code) => { process.exitCode = code; })
    .catch((err) => {
        process.stderr.write(`okf-memory: ${err?.message ?? String(err)}\n`);
        process.exitCode = 2;
    });
