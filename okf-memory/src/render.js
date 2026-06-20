// Dependencies:
// None.

// :: {frontmatter:OBJECT, body:STRING} -> STRING
// Renders an OKF concept (a frontmatter object + a markdown body) into a
// concept document. Undefined/null frontmatter values are omitted; array
// values are written as inline YAML lists. This is the single renderer used
// by both the batch producer and the live producer.
export function renderConcept({ frontmatter, body }) {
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
    lines.push('---', '', String(body).trimEnd(), '');
    return lines.join('\n');
}
