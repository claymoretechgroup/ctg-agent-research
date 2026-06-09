// Dependencies:
// None yet.

// Defines a concrete project and its ordered tasks for a single run
export default class AgentProject {

    /* Instance Fields */
    _name;          // Project name used to identify the concrete run definition
    _acceptanceCriteria;  // Project-level completion criteria used to judge whether the overall run succeeded
    _workspaceDir;  // Absolute workspace directory where task artifacts are read and written
    _tasks;         // Ordered task definitions appended to the project for sequential execution

    // CONSTRUCTOR :: {name:STRING|VOID, acceptanceCriteria:STRING|VOID, workspaceDir:STRING|VOID} -> this
    // Creates a project with an ordered task list, project-level acceptance criteria, and workspace root
    constructor(config = {}) {
        this._name = config.name;
        this._acceptanceCriteria = config.acceptanceCriteria;
        this._workspaceDir = config.workspaceDir;
        this._tasks = [];
    }

    /**
     *
     * Properties
     *
     */

    // GETTER :: VOID -> STRING|VOID
    // Returns the project name
    get name() {
        return this._name;
    }

    // GETTER :: VOID -> STRING|VOID
    // Returns the project-level acceptance criteria for the run
    get acceptanceCriteria() {
        return this._acceptanceCriteria;
    }

    // GETTER :: VOID -> STRING|VOID
    // Returns the absolute workspace directory for project artifacts
    get workspaceDir() {
        return this._workspaceDir;
    }

    // GETTER :: VOID -> [{description:STRING, instructions:STRING|VOID, constraints:[STRING], inputs:[STRING], outputs:[STRING]}]
    // Returns the ordered tasks for the project
    get tasks() {
        return this._tasks;
    }

    /**
     *
     * Instance Methods
     *
     */

    // :: {description:STRING, instructions:STRING|VOID, constraints:[STRING]|VOID, inputs:[STRING]|VOID, outputs:[STRING]|VOID} -> this
    // Appends a task to the project in execution order
    // NOTE: Inputs and outputs are relative artifact paths resolved from workspaceDir
    task(config = {}) {
        this._tasks.push({
            description: config.description,
            instructions: config.instructions,
            constraints: config.constraints ?? [],
            inputs: config.inputs ?? [],
            outputs: config.outputs ?? [],
        });

        return this;
    }

    // :: INT -> {description:STRING, instructions:STRING|VOID, constraints:[STRING], inputs:[STRING], outputs:[STRING]}|VOID
    // Returns the task at the given index
    getTask(index) {
        return this._tasks[index];
    }

    /**
     *
     * Static Methods
     *
     */

    // Static Factory Method :: {name:STRING|VOID, acceptanceCriteria:STRING|VOID, workspaceDir:STRING|VOID} -> agentProject
    // Creates a new AgentProject instance
    static init(config = {}) {
        return new this(config);
    }
}
