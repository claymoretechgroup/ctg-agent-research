---
type: Test Plan
title: CTG API Client — conformance test suite
description: The workspace now contains a Node built-in test suite at test/ctg-api-client.test.mjs and test/ctg-error.test.mjs plus ESM test runner setup in package.json, and both test files pass syntax verification with node --check. The next handoff is implementation of src/index.js and related source so node --test can run the conformance suite.
derived_from: /designs/ctg-api-client.javascript.md
resource: reference-run/workspace/test/ctg-api-client.test.mjs
produced_by: write_conformance_tests
run_id: run_003
tags: [api-client, tests]
timestamp: 2026-06-18T03:00:00.000Z
---

The workspace now contains a Node built-in test suite at test/ctg-api-client.test.mjs and test/ctg-error.test.mjs plus ESM test runner setup in package.json, and both test files pass syntax verification with node --check. The next handoff is implementation of src/index.js and related source so node --test can run the conformance suite.

Conformance suite for the [JavaScript spec](/designs/ctg-api-client.javascript.md),
exercised against the [implementation](/modules/ctg-api-client.md).
