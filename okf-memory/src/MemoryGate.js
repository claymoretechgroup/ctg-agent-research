// Dependencies:
// ./OkfMemoryValidator.js, ./loadBundle.js

import OkfMemoryValidator from './OkfMemoryValidator.js';
import { loadBundle } from './loadBundle.js';

// A deterministic Tier-1 gate over an OKF memory bundle. Wraps the
// validator with pass/fail gate semantics and a transition mapping, so an
// execution loop can validate a task's artifact output BEFORE firing its
// transition. A gate failure is mapped to a remediation transition key
// rather than allowing a `completed` status to propagate over malformed
// memory.
export default class MemoryGate {

    /* Instance Fields */
    _validator;     // The OkfMemoryValidator used to produce reports
    _onFailKey;     // Transition key returned when the gate fails (default 'needs_more_info')

    // CONSTRUCTOR :: {validator:okfMemoryValidator|VOID, profile:OBJECT|VOID, onFailKey:STRING|VOID} -> this
    // Creates a gate bound to a validator and a failure transition key
    constructor(config = {}) {
        this._validator = config.validator ?? OkfMemoryValidator.init({ profile: config.profile });
        this._onFailKey = config.onFailKey ?? 'needs_more_info';
    }

    /**
     *
     * Properties
     *
     */

    // GETTER :: VOID -> okfMemoryValidator
    // Returns the validator backing the gate
    get validator() {
        return this._validator;
    }

    // GETTER :: VOID -> STRING
    // Returns the transition key emitted when the gate fails
    get onFailKey() {
        return this._onFailKey;
    }

    /**
     *
     * Instance Methods
     *
     */

    // :: [CONCEPT_RECORD] -> {passed:BOOLEAN, report:OBJECT}
    // Validates already-parsed concept records (pure; no filesystem)
    check(concepts = []) {
        const report = this._validator.validate(concepts);
        return { passed: report.valid, report };
    }

    // :: STRING -> PROMISE({passed:BOOLEAN, report:OBJECT})
    // Loads a bundle directory and validates it
    async checkBundle(bundleDir) {
        const concepts = await loadBundle(bundleDir);
        return this.check(concepts);
    }

    // :: ({status:STRING, bundleDir:STRING}|{status:STRING, concepts:[CONCEPT_RECORD]}) -> PROMISE({status:STRING, gated:BOOLEAN, report:OBJECT})
    // Applies the gate to a task result: if the proposed status would advance
    // the run but the bundle is invalid, the status is overridden to the
    // failure key. A non-advancing status (already a failure) is left as-is.
    async gate(config = {}) {
        const proposedStatus = config.status;
        const { passed, report } = config.concepts
            ? this.check(config.concepts)
            : await this.checkBundle(config.bundleDir);

        if (passed || proposedStatus === this._onFailKey) {
            return { status: proposedStatus, gated: false, report };
        }

        return { status: this._onFailKey, gated: true, report };
    }

    /**
     *
     * Static Methods
     *
     */

    // Static Factory Method :: {validator:okfMemoryValidator|VOID, profile:OBJECT|VOID, onFailKey:STRING|VOID} -> memoryGate
    // Creates a new MemoryGate instance
    static init(config = {}) {
        return new this(config);
    }
}
