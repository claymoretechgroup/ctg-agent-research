// Dependencies:
// ../../okf-memory/src/index.js

import { retrieveFromBundle, formatConceptsForPrompt } from '../../okf-memory/src/index.js';

// :: OBJECT -> STRING
// The default base prompt, mirroring AgentWorker's built-in renderer, used
// when no basePrompt is supplied. Memory is prepended to this.
function defaultBasePrompt({ payload } = {}) {
    const data = payload ?? {};
    const task = data.task ?? {};
    const lines = [
        `Project: ${data.projectName ?? ''}`,
        `Acceptance criteria: ${data.acceptanceCriteria ?? ''}`,
        `Task: ${task.description ?? ''}`,
    ];
    if (task.instructions) lines.push(`Instructions: ${task.instructions}`);
    if (Array.isArray(task.constraints) && task.constraints.length > 0) {
        lines.push(`Constraints: ${task.constraints.join('; ')}`);
    }
    if (Array.isArray(task.inputs) && task.inputs.length > 0) {
        lines.push(`Inputs: ${task.inputs.join(', ')}`);
    }
    if (Array.isArray(task.outputs) && task.outputs.length > 0) {
        lines.push(`Outputs: ${task.outputs.join(', ')}`);
    }
    return lines.join('\n');
}

// :: OBJECT -> STRING
// Default query: the task's own description, instructions, and constraints.
function defaultQueryFrom(payload = {}) {
    const task = payload.task ?? {};
    return [task.description, task.instructions, ...(task.constraints ?? [])]
        .filter(Boolean)
        .join(' ');
}

// :: {bundleDir:STRING, basePrompt:FUNCTION|STRING|VOID, limit:INT|VOID, types:[STRING]|NULL, queryFrom:FUNCTION|VOID} -> FUNCTION
// Builds an AgentWorker `onPrompt` callback that retrieves the most relevant
// OKF concepts from a memory bundle and prepends them to the base prompt. This
// is the consumption seam: each task's agent gets cross-run memory at prompt
// construction time. Retrieval is best-effort — if the bundle is missing or
// unreadable, the base prompt is returned unchanged so memory never blocks a run.
export function makeMemoryPrompt(config = {}) {
    const { bundleDir, basePrompt, limit = 5, types = null, queryFrom = defaultQueryFrom } = config;

    return async (promptConfig = {}) => {
        const base = typeof basePrompt === 'function'
            ? basePrompt(promptConfig)
            : (basePrompt ?? defaultBasePrompt(promptConfig));

        if (!bundleDir) {
            return base;
        }

        let memoryBlock = '';
        try {
            const concepts = await retrieveFromBundle(bundleDir, {
                query: queryFrom(promptConfig.payload ?? {}),
                types,
                limit,
            });
            memoryBlock = formatConceptsForPrompt(concepts);
        } catch {
            memoryBlock = '';
        }

        return memoryBlock ? `${memoryBlock}\n\n${base}` : base;
    };
}
