import { exec } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

// Bridges ready task messages to a concrete CLI agent runner
export default class AgentWorker {

    /* Instance Fields */
    _runnerCommand;   // Base CLI command used to invoke the configured agent runner
    _onPrompt;        // Callback that turns execution context into the prompt string passed to the CLI runner
    _onRun;           // Callback that turns command and prompt context into the final shell command string

    // CONSTRUCTOR :: {runnerCommand:STRING|VOID, onPrompt:FUNCTION|VOID, onRun:FUNCTION|VOID} -> this
    // Creates a worker with configured CLI runner invocation behavior
    constructor(config = {}) {
        this._runnerCommand = config.runnerCommand;
        this._onPrompt = config.onPrompt;
        this._onRun = config.onRun;
    }

    /**
     *
     * Properties
     *
     */

    // GETTER :: VOID -> STRING|VOID
    // Returns the configured base CLI command
    get runnerCommand() {
        return this._runnerCommand;
    }

    // GETTER :: VOID -> FUNCTION|VOID
    // Returns the configured prompt callback
    get onPrompt() {
        return this._onPrompt;
    }

    // GETTER :: VOID -> FUNCTION|VOID
    // Returns the configured run callback
    get onRun() {
        return this._onRun;
    }

    /**
     *
     * Instance Methods
     *
     */

    // :: {message:OBJECT, project:agentProject, onMessage:FUNCTION} -> PROMISE(this)
    // Starts delegated CLI work asynchronously and reports the eventual result message through the provided callback
    async execute(config = {}) {
        const message = config.message;
        const project = config.project;
        const onMessage = config.onMessage;

        if (!this._runnerCommand) throw new Error('AgentWorker requires a runnerCommand');
        if (typeof this._onRun !== 'function') throw new Error('AgentWorker requires an onRun callback');
        if (!message) throw new Error('AgentWorker.execute requires a message');
        if (typeof onMessage !== 'function') throw new Error('AgentWorker.execute requires an onMessage callback');

        Promise.resolve()
            .then(async () => {
                const task = message.payload;
                const payload = this._getRunnerPayload({ task, project });
                // Awaited so onPrompt may be async (e.g. retrieving memory).
                // A synchronous onPrompt returning a string still works unchanged.
                const prompt = await this._getPrompt({
                    payload,
                    message,
                    project,
                });
                const shellCommand = this._onRun({
                    runnerCommand: this._runnerCommand,
                    prompt,
                    payload,
                    message,
                    project,
                });

                return {
                    shellCommand,
                    workspaceDir: project?.workspaceDir,
                };
            })
            .then(({ shellCommand, workspaceDir }) => this._runShellCommand(shellCommand, workspaceDir))
            .then((result) => onMessage(this._getResultMessage(result)))
            .catch((error) => onMessage(this._getErrorMessage(error)));

        return this;
    }

    /**
     *
     * Private Methods
     *
     */

    // :: STRING -> PROMISE({status:STRING, payload:OBJECT})
    // Executes the generated shell command in the project workspace and returns a normalized success result
    async _runShellCommand(shellCommand, workspaceDir) {
        const result = await execAsync(shellCommand, {
            cwd: workspaceDir,
        });

        return {
            status: 'DONE',
            payload: {
                shellCommand,
                stdout: result.stdout,
                stderr: result.stderr,
            },
        };
    }

    // :: {payload:OBJECT, message:OBJECT, project:agentProject} -> STRING
    // Returns the prompt string passed to the configured CLI runner, using the configured override when provided
    _getPrompt(config = {}) {
        if (typeof this._onPrompt === 'function') {
            return this._onPrompt(config);
        }

        const payload = config.payload ?? {};
        const task = payload.task ?? {};
        const lines = [
            `Project: ${payload.projectName ?? ''}`,
            `Acceptance criteria: ${payload.acceptanceCriteria ?? ''}`,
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

    // :: {task:OBJECT|VOID, project:agentProject|VOID} -> OBJECT
    // Returns the normalized runner payload with full artifact paths resolved from project.workspaceDir
    _getRunnerPayload(config = {}) {
        const task = config.task ?? {};
        const project = config.project;
        const workspaceDir = project?.workspaceDir;

        return {
            projectName: project?.name,
            acceptanceCriteria: project?.acceptanceCriteria,
            workspaceDir,
            task: {
                description: task.description,
                instructions: task.instructions,
                constraints: task.constraints ?? [],
                inputs: this._resolveArtifactPaths(task.inputs ?? [], workspaceDir),
                outputs: this._resolveArtifactPaths(task.outputs ?? [], workspaceDir),
            },
        };
    }

    // :: [STRING] -> [STRING]
    // Resolves relative artifact paths against the project workspace directory
    _resolveArtifactPaths(paths = [], workspaceDir) {
        return paths.map((artifactPath) => {
            if (!workspaceDir) return artifactPath;
            return path.resolve(workspaceDir, artifactPath);
        });
    }

    // :: OBJECT|VOID -> {status:INT, payload:OBJECT}
    // Returns a normalized result message from the raw runner result
    _getResultMessage(result) {
        const status = result?.status ?? 'DONE';

        return {
            status: this._normalizeStatus(status),
            payload: result?.payload ?? result ?? {},
        };
    }

    // :: STRING|INT|VOID -> INT
    // Normalizes runner status output into worker-to-vizor result statuses
    _normalizeStatus(status) {
        if (typeof status === 'number') return status;

        const normalizedStatus = String(status ?? '').toUpperCase();

        if (normalizedStatus === 'DONE') return 1;
        if (normalizedStatus === 'FAIL') return 2;
        if (normalizedStatus === 'ERROR') return 3;

        throw new Error(`Unsupported runner status: ${String(status)}`);
    }

    // :: ERROR -> {status:INT, payload:{error:STRING}}
    // Returns a normalized error message for runner failures
    _getErrorMessage(error) {
        return {
            status: 3,
            payload: {
                error: error?.message ?? String(error),
            },
        };
    }

    /**
     *
     * Static Methods
     *
     */

    // Static Factory Method :: {runnerCommand:STRING|VOID, onPrompt:FUNCTION|VOID, onRun:FUNCTION|VOID} -> agentWorker
    // Creates a new AgentWorker instance
    static init(config = {}) {
        return new this(config);
    }
}
