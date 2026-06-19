// Dependencies:
// node:path (builtin, posix helpers only).

import { posix } from 'node:path';

// The closed type vocabulary and the profile's reference/retirement keys.
// See docs/ARTIFACT-TYPES.md and docs/OKF-MEMORY-PROFILE.md.
export const MEMORY_PROFILE = {
    id: 'okf-memory.profile.v1',
    okfVersion: '0.1',
    types: {
        'Project Brief': { rootAllowed: true, requires: [] },
        'Design Doc': { requires: ['derived_from'] },
        'Specification': { requires: ['derived_from'] },
        'Test Plan': { requires: ['derived_from'] },
        'Code Module': { requires: ['derived_from', 'resource'] },
        'Review': { requires: ['targets'] },
        'Outcome': { requires: ['derived_from'] },
        'Reference': { requires: ['resource'] },
    },
    // Extension keys whose values are in-bundle concept-id references.
    referenceKeys: ['derived_from', 'targets', 'superseded_by'],
};

// :: ANY -> [STRING]
// Normalizes a frontmatter reference value (scalar or list) to concept ids.
function asConceptIds(value) {
    if (value === null || value === undefined || value === '') {
        return [];
    }
    const list = Array.isArray(value) ? value : [value];
    return list
        .map((entry) => String(entry).trim())
        .filter((entry) => entry !== '')
        .map((entry) => {
            let id = entry.startsWith('/') ? entry.slice(1) : entry;
            if (id.endsWith('.md')) {
                id = id.slice(0, -'.md'.length);
            }
            return id;
        });
}

// :: (STRING, STRING) -> STRING|NULL
// Resolves an in-bundle markdown link to a concept id, or null if the link
// is external (has a scheme), is not a .md target, or is empty.
function resolveBodyLink(link, fromConceptId) {
    const target = link.split('#')[0].trim();
    if (target === '' || /^[a-z][a-z0-9+.-]*:/i.test(target)) {
        return null;
    }
    if (!target.endsWith('.md')) {
        return null;
    }
    const path = target.startsWith('/')
        ? target.slice(1)
        : posix.normalize(posix.join(posix.dirname(fromConceptId), target));
    return path.endsWith('.md') ? path.slice(0, -'.md'.length) : path;
}

// :: STRING -> [STRING]
// Extracts every markdown link target from a body.
function extractLinkTargets(body) {
    const targets = [];
    const pattern = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    let match = pattern.exec(body);
    while (match !== null) {
        targets.push(match[1]);
        match = pattern.exec(body);
    }
    return targets;
}

// :: ANY -> BOOLEAN
// True when a required frontmatter value is present and non-empty.
function isPresent(value) {
    if (value === null || value === undefined) {
        return false;
    }
    if (typeof value === 'string') {
        return value.trim() !== '';
    }
    if (Array.isArray(value)) {
        return value.length > 0;
    }
    return true;
}

// Validates an OKF memory bundle against the profile (Tier 1, deterministic).
export default class OkfMemoryValidator {

    /* Instance Fields */
    _profile;   // The type/profile registry used for validation

    // CONSTRUCTOR :: {profile:OBJECT|VOID} -> this
    // Creates a validator bound to a profile (defaults to MEMORY_PROFILE)
    constructor(config = {}) {
        this._profile = config.profile ?? MEMORY_PROFILE;
    }

    /**
     *
     * Properties
     *
     */

    // GETTER :: VOID -> OBJECT
    // Returns the active profile
    get profile() {
        return this._profile;
    }

    /**
     *
     * Instance Methods
     *
     */

    // :: [{conceptId:STRING, isIndex:BOOLEAN|VOID, isLog:BOOLEAN|VOID, frontmatter:OBJECT|NULL, body:STRING|VOID, parseError:STRING|VOID}]
    //      -> {valid:BOOLEAN, errors:[FINDING], warnings:[FINDING], derived:OBJECT}
    // Runs the full Tier-1 check catalog and returns a structured report.
    validate(concepts = []) {
        const errors = [];
        const warnings = [];
        const add = (severity, code, conceptId, message) => {
            (severity === 'error' ? errors : warnings).push({ code, severity, conceptId, message });
        };

        const allIds = new Set(concepts.map((c) => c.conceptId));
        const conceptDocs = concepts.filter((c) => !c.isIndex && !c.isLog);
        const referenced = new Set();
        const resourceMap = {};
        const edges = [];

        // Accumulate everything an index or any concept points at, for reachability.
        for (const concept of concepts) {
            for (const link of extractLinkTargets(concept.body ?? '')) {
                const id = resolveBodyLink(link, concept.conceptId);
                if (id !== null) {
                    referenced.add(id);
                }
            }
        }

        // Phase: structural + profile-semantic over concept documents.
        for (const concept of conceptDocs) {
            const { conceptId } = concept;

            if (concept.parseError || concept.frontmatter === null) {
                add('error', 'OKF001', conceptId, `No parseable frontmatter (${concept.parseError ?? 'missing'})`);
                continue;
            }

            const fm = concept.frontmatter;
            const type = fm.type;

            if (!isPresent(type)) {
                add('error', 'OKF002', conceptId, 'Missing required non-empty `type`');
                continue;
            }

            const typeSpec = this._profile.types[type];

            if (!typeSpec) {
                add('warning', 'PROF001', conceptId, `Type "${type}" is not in the profile vocabulary`);
            } else {
                for (const requiredKey of typeSpec.requires) {
                    if (!isPresent(fm[requiredKey])) {
                        add('error', 'PROF002', conceptId, `Type "${type}" requires \`${requiredKey}\``);
                    }
                }
            }

            if (!isPresent(fm.timestamp)) {
                add('warning', 'FRESH002', conceptId, 'No `timestamp`; freshness cannot be checked');
            }

            // Reference integrity for structural reference keys.
            for (const refKey of this._profile.referenceKeys) {
                for (const targetId of asConceptIds(fm[refKey])) {
                    referenced.add(targetId);
                    edges.push({ from: conceptId, to: targetId, via: refKey });
                    if (!allIds.has(targetId)) {
                        add('error', 'REF001', conceptId, `\`${refKey}\` references missing concept "${targetId}"`);
                    }
                }
            }

            // Body link integrity (warning per profile).
            for (const link of extractLinkTargets(concept.body ?? '')) {
                const targetId = resolveBodyLink(link, conceptId);
                if (targetId !== null && !allIds.has(targetId)) {
                    add('warning', 'REF002', conceptId, `Body link to missing concept "${targetId}"`);
                }
            }

            // Resource map for duplicate detection (live concepts only).
            const retired = fm.deprecated === true || isPresent(fm.superseded_by);
            if (isPresent(fm.resource) && !retired) {
                const key = String(fm.resource).trim();
                (resourceMap[key] ??= []).push(conceptId);
            }
        }

        // Freshness: a concept older than something it derives from is stale.
        const fmById = new Map(conceptDocs.map((c) => [c.conceptId, c.frontmatter]));
        for (const concept of conceptDocs) {
            const fm = concept.frontmatter;
            if (fm === null || !isPresent(fm.timestamp)) {
                continue;
            }
            const self = Date.parse(fm.timestamp);
            if (Number.isNaN(self)) {
                continue;
            }
            for (const targetId of asConceptIds(fm.derived_from)) {
                const targetFm = fmById.get(targetId);
                if (!targetFm || !isPresent(targetFm.timestamp)) {
                    continue;
                }
                const targetTime = Date.parse(targetFm.timestamp);
                if (!Number.isNaN(targetTime) && self < targetTime) {
                    add('warning', 'FRESH001', concept.conceptId, `Older than \`derived_from\` source "${targetId}" (stale provenance)`);
                }
            }
        }

        // Duplicate live resources.
        for (const [resource, ids] of Object.entries(resourceMap)) {
            if (ids.length > 1) {
                for (const conceptId of ids) {
                    add('warning', 'DUP001', conceptId, `Resource "${resource}" is shared by ${ids.length} live concepts`);
                }
            }
        }

        // Reachability: a non-root concept referenced by nothing is an orphan.
        for (const concept of conceptDocs) {
            const fm = concept.frontmatter;
            const typeSpec = fm ? this._profile.types[fm.type] : undefined;
            const isRoot = typeSpec?.rootAllowed === true;
            if (!isRoot && !referenced.has(concept.conceptId)) {
                add('warning', 'ORPH001', concept.conceptId, 'Not referenced by any concept, index, or link');
            }
        }

        // Non-root index.md with frontmatter (OKF §11).
        for (const concept of concepts) {
            if (concept.isIndex && concept.conceptId !== 'index' && concept.frontmatter !== null) {
                add('warning', 'IDX001', concept.conceptId, 'Non-root index.md should not carry frontmatter');
            }
        }

        const byType = {};
        const entryConceptIds = [];
        for (const concept of conceptDocs) {
            const type = concept.frontmatter?.type;
            if (isPresent(type)) {
                byType[type] = (byType[type] ?? 0) + 1;
                if (this._profile.types[type]?.rootAllowed === true) {
                    entryConceptIds.push(concept.conceptId);
                }
            }
        }

        return {
            valid: errors.length === 0,
            errors,
            warnings,
            derived: {
                conceptIds: conceptDocs.map((c) => c.conceptId),
                byType,
                entryConceptIds,
                edges,
                resourceMap,
            },
        };
    }

    /**
     *
     * Static Methods
     *
     */

    // Static Factory Method :: {profile:OBJECT|VOID} -> okfMemoryValidator
    // Creates a new OkfMemoryValidator instance
    static init(config = {}) {
        return new this(config);
    }
}
