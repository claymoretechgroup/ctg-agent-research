// Dependencies:
// None yet.

// Manages runtime task flow for a single AgentProject run
export default class AgentVizor {

    /* Static Fields */
    
    // Possible message statuses supported by the queue
    static STATUS = {
        "READY":0,   // Vizor-side signal that a task is ready to delegate to the worker
        "DONE":1,    // Worker-side result meaning the task completed successfully
        "FAIL":2,    // Worker-side result meaning the task ran but did not achieve its intended outcome
        "ERROR":3,   // Worker-side result meaning the task did not execute cleanly enough to produce a valid outcome
    }

    /* Instance Fields */
    _worker;             // Local worker integration used to execute delegated tasks
    _isRunning;          // Whether the queue is currently allowed to continue processing delegated work
    _project;            // Stored AgentProject for the active run
    _currentTaskIndex;   // Current task position within the ordered project task list
    _results;            // Ordered non-ready messages shaped like {status:STATUS.DONE|STATUS.FAIL|STATUS.ERROR, payload:OBJECT}
   

    // CONSTRUCTOR :: {worker:agentWorker|VOID} -> this
    // Creates a vizor instance with minimal runtime state
    constructor(config = {}) {
        this._worker = config.worker;
        this._isRunning = false;
        this._project = null;
        this._currentTaskIndex = null;
        this._results = [];
    }

    /**
     *
     * Properties
     *
     */

    // GETTER :: VOID -> agentProject|VOID
    // Returns the currently stored project
    get project() {
        return this._project;
    }

    // GETTER :: VOID -> [{status:STATUS.DONE|STATUS.FAIL|STATUS.ERROR, payload:OBJECT}]
    // Returns non-ready messages received during the run
    get results() {
        return this._results;
    }

    // GETTER :: VOID -> BOOL
    // Returns whether the queue is currently running
    get isRunning() {
        return this._isRunning;
    }

    /**
     *
     * Instance Methods
     *
     */

    // :: agentProject -> PROMISE(this)
    // Starts a run, marks the queue as running, stores the project, and reads the first ready task message
    // NOTE: The proof of concept assumes task order is the project task order
    async start(project) {
        this._isRunning = true;
        this._project = project;
        this._currentTaskIndex = 0;

        const message = this._getCurrentTaskMessage();
        if (!message) return this.stop();

        await this.read(message);
        return this;
    }

    // :: {status:INT, payload:OBJECT}|VOID -> PROMISE(this)
    // Reads a message into runtime handling when one is provided
    async read(message) {
        if (!this._isRunning) return this;
        if (!message) return this;

        await this._handleMessage(message);
        return this;
    }

    // :: VOID -> this
    // Stops the run by toggling the queue into a non-running state
    stop() {
        this._isRunning = false;
        return this;
    }

    /**
     *
     * Private Methods
     *
     */

    // :: {status:INT, payload:OBJECT} -> PROMISE(this)
    // Routes a message according to status so ready messages trigger delegation and non-ready messages are stored as results
    async _handleMessage(message) {
        if (!message) return this;

        if (message.status === this.constructor.STATUS.READY) {
            await this._delegate(message);
            return this;
        }

        return this._processResult(message);
    }

    // :: {status:STATUS.READY, payload:OBJECT} -> PROMISE(this)
    // Delegates a ready task message to the worker without blocking future result delivery into the vizor
    // NOTE: Delegation should pass full artifact paths resolved from project.workspaceDir so the runner reads and writes the intended files
    // NOTE: Worker presence is required for active execution
    async _delegate(message) {
        if (!this._isRunning) return this;
        if (!this._worker) throw new Error("AgentVizor requires a worker to delegate tasks");

        await this._worker.execute({
            message,
            project: this._project,
            onMessage: async (nextMessage) => {
                await this.read(nextMessage);
            },
        });

        return this;
    }

    // :: {status:STATUS.DONE|STATUS.FAIL|STATUS.ERROR, payload:OBJECT} -> PROMISE(this)
    // Stores a non-ready result message, advances the task pointer, and reads the next ready message when one exists
    async _processResult(result) {
        this._results.push(result);

        if (!this._hasNextTask()) return this.stop();

        this._currentTaskIndex += 1;

        const message = this._getCurrentTaskMessage();
        if (!message) return this.stop();

        await this.read(message);
        return this;
    }

    // :: VOID -> OBJECT|VOID
    // Returns the current task from the stored project
    _getCurrentTask() {
        if (!this._project || !Array.isArray(this._project.tasks)) return;
        return this._project.tasks[this._currentTaskIndex];
    }

    // :: VOID -> OBJECT|VOID
    // Returns the current task as a ready message shaped like {status, payload}
    _getCurrentTaskMessage() {
        const task = this._getCurrentTask();
        if (!task) return;

        return {
            status: this.constructor.STATUS.READY,
            payload: task,
        };
    }

    // :: VOID -> BOOL
    // Returns whether another task exists after the current one
    _hasNextTask() {
        if (!this._project || !Array.isArray(this._project.tasks)) return false;
        return this._currentTaskIndex + 1 < this._project.tasks.length;
    }

    /**
     *
     * Static Methods
     *
     */

    // Static Factory Method :: {worker:agentWorker|VOID} -> agentVizor
    // Creates a new AgentVizor instance
    static init(config = {}) {
        return new this(config);
    }
}
