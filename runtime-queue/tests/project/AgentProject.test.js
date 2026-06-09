import test from 'node:test';
import assert from 'node:assert/strict';

import { AgentProject } from '../../src/index.js';

test('stores name acceptanceCriteria and workspaceDir from init config', () => {
    const project = AgentProject.init({
        name: 'example-project',
        acceptanceCriteria: 'Produce the expected artifacts.',
        workspaceDir: '/tmp/example-project',
    });

    assert.equal(project.name, 'example-project');
    assert.equal(project.acceptanceCriteria, 'Produce the expected artifacts.');
    assert.equal(project.workspaceDir, '/tmp/example-project');
});

test('starts with an empty ordered task list', () => {
    const project = AgentProject.init();

    assert.deepEqual(project.tasks, []);
});

test('task appends ordered task definitions and returns this', () => {
    const project = AgentProject.init({ name: 'ordered-project' });

    const result = project
        .task({
            description: 'First task',
            instructions: 'Do the first thing.',
            constraints: ['Keep it small.'],
            inputs: ['docs/input-a.md'],
            outputs: ['docs/output-a.md'],
        })
        .task({
            description: 'Second task',
            instructions: 'Do the second thing.',
            constraints: ['Keep it tidy.'],
            inputs: ['docs/input-b.md'],
            outputs: ['docs/output-b.md'],
        });

    assert.equal(result, project);
    assert.deepEqual(project.tasks, [
        {
            description: 'First task',
            instructions: 'Do the first thing.',
            constraints: ['Keep it small.'],
            inputs: ['docs/input-a.md'],
            outputs: ['docs/output-a.md'],
        },
        {
            description: 'Second task',
            instructions: 'Do the second thing.',
            constraints: ['Keep it tidy.'],
            inputs: ['docs/input-b.md'],
            outputs: ['docs/output-b.md'],
        },
    ]);
});

test('task fills missing constraints inputs and outputs with empty arrays', () => {
    const project = AgentProject.init();

    project.task({
        description: 'Minimal task',
    });

    assert.deepEqual(project.tasks, [
        {
            description: 'Minimal task',
            instructions: undefined,
            constraints: [],
            inputs: [],
            outputs: [],
        },
    ]);
});

test('getTask returns the task at the requested index', () => {
    const project = AgentProject.init()
        .task({ description: 'First task' })
        .task({ description: 'Second task' });

    assert.deepEqual(project.getTask(1), {
        description: 'Second task',
        instructions: undefined,
        constraints: [],
        inputs: [],
        outputs: [],
    });
});

test('relative input and output paths remain relative in stored task definitions', () => {
    const project = AgentProject.init({
        workspaceDir: '/tmp/workspace',
    }).task({
        description: 'Artifact task',
        inputs: ['artifacts/input.txt'],
        outputs: ['artifacts/output.txt'],
    });

    assert.deepEqual(project.getTask(0), {
        description: 'Artifact task',
        instructions: undefined,
        constraints: [],
        inputs: ['artifacts/input.txt'],
        outputs: ['artifacts/output.txt'],
    });
});

test('getTask returns undefined for an out of range index', () => {
    const project = AgentProject.init().task({ description: 'Only task' });

    assert.equal(project.getTask(5), undefined);
});

test('project allows tasks without instructions inputs or outputs', () => {
    const project = AgentProject.init().task({
        description: 'Loose task',
        constraints: ['Only preserve description and constraints.'],
    });

    assert.deepEqual(project.getTask(0), {
        description: 'Loose task',
        instructions: undefined,
        constraints: ['Only preserve description and constraints.'],
        inputs: [],
        outputs: [],
    });
});
