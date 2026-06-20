// Dependencies:
// node:fs/promises, node:path (builtins). ./render.js

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { renderConcept } from './render.js';

// :: (STRING, OBJECT) -> PROMISE(STRING)
// Writes (or overwrites) a single OKF concept into a bundle directory and
// returns the absolute path written. The spec is the live-producer contract:
//
//   {
//     conceptId, type,                       // required
//     title, description, resource,          // optional scalars
//     derivedFrom, targets,                  // optional id refs (string or array)
//     verdict, producedBy, runId, tags,      // optional metadata
//     timestamp,                             // optional ISO 8601 (caller-supplied)
//     body | bodyFile                        // body text, or a file to read it from
//   }
//
// Timestamps are caller-supplied on purpose: this module never reads the
// clock, so producing is deterministic given its inputs.
export async function produceConcept(bundleDir, spec) {
    if (!spec || !spec.conceptId || !spec.type) {
        throw new Error('produceConcept requires a spec with at least conceptId and type');
    }

    const body = spec.body !== undefined && spec.body !== null
        ? spec.body
        : (spec.bodyFile ? await readFile(spec.bodyFile, 'utf8') : '');

    const frontmatter = {
        type: spec.type,
        title: spec.title,
        description: spec.description,
        derived_from: spec.derivedFrom,
        targets: spec.targets,
        resource: spec.resource,
        verdict: spec.verdict,
        produced_by: spec.producedBy,
        run_id: spec.runId,
        tags: spec.tags,
        timestamp: spec.timestamp,
    };

    const path = `${bundleDir}/${spec.conceptId}.md`;
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, renderConcept({ frontmatter, body }));
    return path;
}
