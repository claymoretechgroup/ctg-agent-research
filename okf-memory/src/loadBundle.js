// Dependencies:
// node:fs/promises, node:path (builtins only).

import { readdir, readFile } from 'node:fs/promises';
import { posix, sep } from 'node:path';

import { parseDocument } from './frontmatter.js';

// :: STRING -> STRING
// Normalizes a filesystem-relative path to a posix concept path.
function toPosix(relPath) {
    return sep === '/' ? relPath : relPath.split(sep).join('/');
}

// :: (STRING, STRING) -> [STRING]
// Recursively collects relative paths of all .md files under root.
async function collectMarkdown(root, dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    const found = [];

    for (const entry of entries) {
        const abs = `${dir}${sep}${entry.name}`;
        if (entry.isDirectory()) {
            found.push(...await collectMarkdown(root, abs));
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
            const rel = abs.slice(root.length + 1);
            found.push(toPosix(rel));
        }
    }

    return found;
}

// :: STRING -> [{conceptId:STRING, path:STRING, isIndex:BOOLEAN, isLog:BOOLEAN, frontmatter:OBJECT|NULL, body:STRING, parseError:STRING|VOID}]
// Reads a bundle directory into the concept records the validator consumes.
export async function loadBundle(bundleDir) {
    const relPaths = (await collectMarkdown(bundleDir, bundleDir)).sort();
    const concepts = [];

    for (const rel of relPaths) {
        const text = await readFile(`${bundleDir}${sep}${rel.split('/').join(sep)}`, 'utf8');
        const parsed = parseDocument(text);
        const base = posix.basename(rel);

        concepts.push({
            conceptId: rel.slice(0, -'.md'.length),
            path: rel,
            isIndex: base === 'index.md',
            isLog: base === 'log.md',
            frontmatter: parsed.frontmatter,
            body: parsed.body,
            parseError: parsed.ok ? undefined : parsed.error,
        });
    }

    return concepts;
}
