---
okf_memory_profile: "okf-memory.profile.v1"
---

# CTG API Client — OKF Memory Bundle

Generated from `orchestrator/reference-run/` by `scripts/bundleFromReferenceRun.js`.

# Concepts

* [CTG API Client](/briefs/ctg-api-client.md) - Minimal, language-agnostic HTTP client specified for faithful cross-language reimplementation.
* [CTG API Client — language-agnostic design](/designs/ctg-api-client.generic.md) - The workspace now contains the canonical design document at workspace/ctg-api-client.design.md covering the required API, execution primitive, validation rules, error model, response shape, security defaults, and out-of-scope behavior. It records judgment calls and is ready for the language-specific spec stage.
* [CTG API Client — JavaScript implementation spec](/designs/ctg-api-client.javascript.md) - The workspace now contains the JavaScript implementation spec at `workspace/ctg-api-client.javascript.spec.md`, translating the design into Node.js/ESM-specific interfaces, fetch-based transport, timeout/cancellation rules, and multipart file-source handling. It records JavaScript judgment calls and leaves no blocking surfaced questions, so the test-generation stage can proceed.
* [CTG API Client — conformance test suite](/tests/ctg-api-client.conformance.md) - The workspace now contains a Node built-in test suite at test/ctg-api-client.test.mjs and test/ctg-error.test.mjs plus ESM test runner setup in package.json, and both test files pass syntax verification with node --check. The next handoff is implementation of src/index.js and related source so node --test can run the conformance suite.
* [CTG API Client — JavaScript implementation](/modules/ctg-api-client.md) - The workspace now enforces maxResponseBytes during streamed response reads in src/ctg-api-client.js, and npm test passes all 25 conformance tests. Added a regression test that fails if size enforcement falls back to buffering via response.text().
* [Review — CTG API Client (round 1)](/reviews/ctg-api-client.r1.md) - Blocking conformance/safety issue found in maxResponseBytes enforcement.
* [Review — CTG API Client (round 2)](/reviews/ctg-api-client.r2.md) - No remaining blocking parity or safety drift after the maxResponseBytes fix.
* [CTG API Client — delivered](/outcomes/ctg-api-client.md) - Run completed: a conformant JavaScript HTTP client passing the full suite.
