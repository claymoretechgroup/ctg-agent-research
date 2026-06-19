---
type: Project Brief
title: CTG API Client
description: Minimal, language-agnostic HTTP client specified for faithful cross-language reimplementation.
tags: [api-client, brief]
timestamp: 2026-06-18T00:00:00.000Z
run_id: run_001
---

# CTG API Client — Project Description

The CTG API Client is a minimal, language-agnostic HTTP client specified as a design document so it can be reimplemented faithfully in any language with an HTTP library. The goal is behavioral parity across implementations without prescribing internal structure — if a method or behavior isn't in the doc, it doesn't exist.

The client is built around a single idea: **one execution primitive, everything else delegates to it.** A static `request` method is the only code path that performs HTTP I/O. All instance methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `upload`) build a full URL, merge headers, and hand off to `request`. This guarantees one place for validation, encoding, and error classification.

The client provides a small, opinionated surface:

- **Construction** via a `Client(baseUrl, config?)` constructor and an `init` static factory (late-bound so subclasses inherit it). Config covers `timeout` (total wall-clock, default 30s) and default `headers`.
- **HTTP methods** for GET/POST/PUT/PATCH/DELETE, plus HEAD/OPTIONS at the primitive level.
- **File upload** via multipart, accepting whichever file source is natural to the runtime (path, bytes, or stream).
- **Token management** (`setToken`/`clearToken`/`getToken`) injecting `Authorization: Bearer …` at the lowest header-priority layer.
- **Header management** (`setHeader`/`setHeaders`/`removeHeader`) — chainable, mid-priority.
- **Three-layer header merge:** automatic (token) < default (setHeader) < per-request.

Two behavioral rules drive the design:

1. **Transport errors throw, HTTP errors don't.** Network-level failures (connection, timeout, DNS, SSL, malformed URL) raise typed errors. HTTP 4xx/5xx returns normally with `ok: false`. Callers escalate HTTP failures themselves using the `HTTP_ERROR` pattern — wrapping a non-ok response in an Error so transport and HTTP errors share the same `on`/`otherwise` handler chain.
2. **Body format auto-detection.** If any top-level body value is a file reference, send multipart; otherwise JSON-encode and auto-set `Content-Type: application/json` unless the caller already set one (case-insensitive). Nested file references are rejected.

Every request returns the same shape: `{status, ok, headers, body}`. Headers are lowercased, duplicates comma-joined per RFC 7230 (except `set-cookie`, collected as a list). Bodies are JSON-decoded when possible, raw string otherwise — the library never throws on non-JSON.

The error system is a typed Error class with `type`, `code`, `msg`, `data`. Error codes are categorized: 1xxx transport (`CONNECTION_FAILED`, `TIMEOUT`, `DNS_FAILED`, `SSL_ERROR`), 2xxx request (`REQUEST_FAILED`), 3xxx validation (`INVALID_URL`, `INVALID_METHOD`, `INVALID_BODY`, `INVALID_HEADER`), 4xxx HTTP escalation (`HTTP_ERROR`). The Error constructor accepts either a name or code (bidirectional lookup). Chainable `.on(type, handler)` fires only the first match; `.otherwise(handler)` is the catch-all. Unknown types/codes throw native argument errors immediately.

Validation rules are explicit: HTTP method allowlist (case-insensitive, uppercased internally); RFC 7230 token regex for header names; CRLF/null stripping for header values (silent, no error); JSON encoding failure → `INVALID_BODY`; missing upload file → `REQUEST_FAILED`.

The design is **sync-first but async-adaptable** — async runtimes return their native async type (Promise/Future/Deferred) and use the runtime's cancellation mechanism, but the behavioral contracts (validation order, error classification, header merge) are identical.

Security is treated as a first-class part of the contract, not a footnote:

- TLS certificate verification on by default; disabling is opt-in only.
- Redirects **not** followed by default (prevents auth header leakage on cross-origin redirects). If an implementation adds redirect-following, it must default off, strip Authorization/Cookie on cross-origin hops, and cap depth at 5.
- Default `User-Agent` (e.g., `CTGAPIClient/1.0`) for server-side traceability.
- System proxy env vars (`HTTP_PROXY` etc.) **not** honored by default — proxies must be deliberate.
- Optional SSRF allowlists (`allowed_schemes`, `allowed_hosts`) reject disallowed targets with `INVALID_URL`. Guidance includes blocking link-local/internal IP ranges and IDN-to-punycode normalization.
- Optional `max_response_bytes` cap (recommended for untrusted endpoints) — exceeded responses raise `REQUEST_FAILED`.
- Error `data` excludes `Authorization` and `Cookie` headers by default; redaction guidance covers bearer tokens, URL credentials, and sensitive body snippets.

**Out of scope, deliberately:** cookie management, retry/backoff, rate limiting, response caching, streaming, WebSockets, OAuth flows, interceptors/middleware, automatic redirects. These belong to callers or higher-level libraries.

The doc closes with a **conformance test suite** — behavioral cases (construction, method validation, header validation, Content-Type auto-detection, body encoding, file upload, token management, header merge priority, response shape, JSON/raw body parsing, transport error classification, error handler chaining, HTTP_ERROR pattern, security defaults, SSRF allowlist, response size limit, error data safety, URL construction) — and an **implementation checklist** (~26 items) that walks an implementer end-to-end from the Error class through to security defaults.

The compatibility policy is strict: new implementations target the design doc only, not any reference implementation's internals. Extensions are allowed (separate connect/read timeouts, additional file source types, redirect-following, etc.) but must not change the default behavior of required APIs.
