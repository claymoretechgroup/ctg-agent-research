// Dependencies:
// ./loadBundle.js

import { loadBundle } from './loadBundle.js';

// :: STRING -> [STRING]
// Lowercase alphanumeric tokens.
function tokenize(text) {
    return String(text ?? '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
}

// :: ([CONCEPT_RECORD], {query:STRING, types:[STRING]|NULL, limit:INT, excludeIds:[STRING]}) -> [CONCEPT_RECORD]
// Deterministically selects the concepts most relevant to a query. Relevance
// is token overlap between the query and each concept's id/title/description/
// type/tags, with an extra point for exact tag matches. Ties break by concept
// id so results are stable. With an empty query, returns the first `limit`
// concepts by id. Index/log documents are never returned.
export function selectConcepts(concepts, options = {}) {
    const { query = '', types = null, limit = 5, excludeIds = [] } = options;
    const queryTokens = new Set(tokenize(query));
    const exclude = new Set(excludeIds);

    const scored = [];
    for (const concept of concepts) {
        if (concept.isIndex || concept.isLog) {
            continue;
        }
        if (exclude.has(concept.conceptId)) {
            continue;
        }
        const fm = concept.frontmatter ?? {};
        if (types && !types.includes(fm.type)) {
            continue;
        }

        const tags = Array.isArray(fm.tags) ? fm.tags : [];
        const haystack = new Set([
            ...tokenize(concept.conceptId),
            ...tokenize(fm.title),
            ...tokenize(fm.description),
            ...tokenize(fm.type),
            ...tags.flatMap(tokenize),
        ]);
        const tagSet = new Set(tags.map((tag) => String(tag).toLowerCase()));

        let score = 0;
        for (const token of queryTokens) {
            if (haystack.has(token)) {
                score += 1;
            }
            if (tagSet.has(token)) {
                score += 1;
            }
        }

        if (queryTokens.size === 0 || score > 0) {
            scored.push({ concept, score });
        }
    }

    scored.sort((a, b) => b.score - a.score || a.concept.conceptId.localeCompare(b.concept.conceptId));
    return scored.slice(0, limit).map((entry) => entry.concept);
}

// :: (STRING, OBJECT) -> PROMISE([CONCEPT_RECORD])
// Loads a bundle directory and selects the most relevant concepts.
export async function retrieveFromBundle(bundleDir, options = {}) {
    const concepts = await loadBundle(bundleDir);
    return selectConcepts(concepts, options);
}

// :: ([CONCEPT_RECORD], {maxItems:INT}) -> STRING
// Renders selected concepts as a compact, progressive-disclosure memory block
// for a prompt: one line per concept (type, title, link, description). Returns
// '' when there is nothing to show.
export function formatConceptsForPrompt(concepts, options = {}) {
    const { maxItems = concepts.length } = options;
    const shown = concepts.slice(0, maxItems);
    if (shown.length === 0) {
        return '';
    }

    const lines = shown.map((concept) => {
        const fm = concept.frontmatter ?? {};
        const title = fm.title || concept.conceptId;
        const head = `- [${fm.type || 'Concept'}] ${title} (/${concept.conceptId}.md)`;
        return fm.description ? `${head}\n  ${fm.description}` : head;
    });

    return `Relevant memory (OKF):\n${lines.join('\n')}`;
}
