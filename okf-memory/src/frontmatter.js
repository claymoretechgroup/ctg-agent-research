// Dependencies:
// None. Minimal YAML-frontmatter parser for OKF concept documents.

// This is NOT a general YAML parser. It supports only the subset OKF
// frontmatter uses in practice:
//   - scalar values:        key: value
//   - inline lists:         key: [a, b, c]
//   - block lists:          key:\n  - a\n  - b
//   - comments and blanks:  # ...  /  (empty line)
// Nested maps are not supported; document producers keep frontmatter flat.

const FENCE = '---';

// :: STRING -> STRING
// Strips a trailing " # comment" from a value (YAML requires whitespace
// before an inline comment), leaving quoted values and '#' inside tokens
// like URL fragments intact when not space-preceded.
function stripInlineComment(value) {
    const match = value.match(/\s#/);
    if (!match) {
        return value;
    }
    return value.slice(0, match.index);
}

// :: STRING -> STRING
// Removes one layer of matching surrounding single or double quotes.
function stripQuotes(token) {
    if (token.length >= 2) {
        const first = token[0];
        const last = token[token.length - 1];
        if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
            return token.slice(1, -1);
        }
    }
    return token;
}

// :: STRING -> STRING|NUMBER|BOOLEAN|NULL
// Coerces a raw scalar token into a JS value. Quoted tokens stay strings.
function coerceScalar(rawToken) {
    const token = rawToken.trim();
    if (token === '') {
        return '';
    }
    const quoted = token[0] === '"' || token[0] === "'";
    if (quoted) {
        return stripQuotes(token);
    }
    if (token === 'true') {
        return true;
    }
    if (token === 'false') {
        return false;
    }
    if (token === 'null' || token === '~') {
        return null;
    }
    if (/^-?\d+$/.test(token)) {
        return Number(token);
    }
    if (/^-?\d+\.\d+$/.test(token)) {
        return Number(token);
    }
    return token;
}

// :: STRING -> OBJECT
// Parses a frontmatter block body (text between the fences) into an object.
export function parseFrontmatter(block) {
    const out = {};
    const lines = block.split('\n');
    let listKey = null;

    for (const raw of lines) {
        const line = raw.replace(/\s+$/, '');
        const trimmed = line.trim();

        if (trimmed === '' || trimmed.startsWith('#')) {
            continue;
        }

        const listItem = line.match(/^\s*-\s+(.*)$/);
        if (listItem && listKey !== null) {
            if (!Array.isArray(out[listKey])) {
                out[listKey] = [];
            }
            out[listKey].push(coerceScalar(stripInlineComment(listItem[1])));
            continue;
        }

        const kv = line.match(/^([A-Za-z0-9_][\w-]*):\s*(.*)$/);
        if (!kv) {
            listKey = null;
            continue;
        }

        const key = kv[1];
        const rest = stripInlineComment(kv[2]).trim();

        if (rest === '') {
            // May open a block list (if `- ` items follow) or be an empty
            // value. Mark tentative null; promoted to [] on first item.
            out[key] = null;
            listKey = key;
            continue;
        }

        listKey = null;

        if (rest.startsWith('[') && rest.endsWith(']')) {
            const inner = rest.slice(1, -1).trim();
            out[key] = inner === ''
                ? []
                : inner.split(',').map((token) => coerceScalar(token));
        } else {
            out[key] = coerceScalar(rest);
        }
    }

    return out;
}

// :: STRING -> {ok:BOOLEAN, frontmatter:OBJECT|NULL, body:STRING, error:STRING|VOID}
// Splits a document into its frontmatter object and markdown body.
// Returns ok:false when no fenced frontmatter block is present (expected
// for reserved files like index.md / log.md).
export function parseDocument(text) {
    const normalized = String(text).replace(/\r\n/g, '\n');
    const lines = normalized.split('\n');

    // Skip leading blank lines before requiring the opening fence.
    let start = 0;
    while (start < lines.length && lines[start].trim() === '') {
        start += 1;
    }

    if (lines[start] !== FENCE) {
        return { ok: false, frontmatter: null, body: normalized, error: 'no frontmatter block' };
    }

    let end = -1;
    for (let i = start + 1; i < lines.length; i += 1) {
        if (lines[i] === FENCE) {
            end = i;
            break;
        }
    }

    if (end === -1) {
        return { ok: false, frontmatter: null, body: normalized, error: 'unterminated frontmatter block' };
    }

    const block = lines.slice(start + 1, end).join('\n');
    const body = lines.slice(end + 1).join('\n');

    return { ok: true, frontmatter: parseFrontmatter(block), body };
}
