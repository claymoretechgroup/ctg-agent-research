#!/usr/bin/env node
// Dependencies:
// ./MemoryGate.js
//
// The subprocess seam: a deterministic gate any execution loop (including
// the Python execution pass) can shell out to.
//
//   node src/cli.js validate <bundleDir> [--json]
//
// Exit codes: 0 = Tier-1 conformant (no errors), 1 = errors, 2 = usage.

import MemoryGate from './MemoryGate.js';

async function main(argv) {
    const [command, bundleDir, ...flags] = argv;

    if (command !== 'validate' || !bundleDir) {
        process.stderr.write('usage: okf-memory validate <bundleDir> [--json]\n');
        return 2;
    }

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

main(process.argv.slice(2))
    .then((code) => { process.exitCode = code; })
    .catch((err) => {
        process.stderr.write(`okf-memory: ${err?.message ?? String(err)}\n`);
        process.exitCode = 2;
    });
