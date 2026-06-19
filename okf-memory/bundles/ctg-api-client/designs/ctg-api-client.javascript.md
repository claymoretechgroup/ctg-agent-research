---
type: Specification
title: CTG API Client — JavaScript implementation spec
description: The workspace now contains the JavaScript implementation spec at `workspace/ctg-api-client.javascript.spec.md`, translating the design into Node.js/ESM-specific interfaces, fetch-based transport, timeout/cancellation rules, and multipart file-source handling. It records JavaScript judgment calls and leaves no blocking surfaced questions, so the test-generation stage can proceed.
derived_from: /designs/ctg-api-client.generic.md
produced_by: write_language_spec
run_id: run_002
tags: [api-client, javascript, spec]
timestamp: 2026-06-18T02:00:00.000Z
---

# CTG API Client JavaScript Implementation Spec

Target language: JavaScript
Target runtime: Node.js 20+ using standard WHATWG APIs (`fetch`, `URL`, `Headers`, `FormData`, `Blob`, `File`, `AbortController`)
Module format: ES modules

## Overview

This spec realizes `ctg-api-client.design.md` for a modern JavaScript server-side runtime. It preserves the design's single-request-primitive contract, typed error model, deterministic header/body behavior, multipart support, and security defaults while pinning down JavaScript-specific naming, async behavior, file-source handling, and transport usage.

This spec is intentionally minimal. It defines the behavior and public interfaces required for tests and implementation, not a full internal architecture.

## Source Design Doc and Traceability Notes

Primary upstream source:
- `workspace/ctg-api-client.design.md`

Realization map:
- Design "Client" -> `CTGApiClient` class with instance state for base URL, timeout, default headers, token, and optional security controls
- Design "canonical request primitive" -> static async `CTGApiClient.request(input)` used by all instance convenience methods
- Design typed error object -> `CTGError` class plus exported numeric/symbolic error-code tables
- Design response object -> plain JavaScript object `{ status, ok, headers, body }`
- Design upload support -> multipart construction from JavaScript file-source values via `FormData`
- Design late-bound factory -> `static init(baseUrl, config)` returning `new this(baseUrl, config)`

## Runtime and Packaging Decisions

- The package should be implemented as an ES module entrypoint.
- The implementation should not add external dependencies unless required later by project constraints. The transport layer uses the runtime's global `fetch`.
- The spec targets Node.js, not browser compatibility. Node-specific file-path upload support is part of this spec.
- The async return type for all transport-performing APIs is `Promise`.

## Public Surface

The module must export:
- `CTGApiClient`
- `CTGError`
- `ERROR_TYPES`
- `ERROR_CODES`

`ERROR_TYPES` maps symbolic names to numeric codes.
`ERROR_CODES` maps numeric codes back to symbolic names.

### `CTGApiClient`

Constructor:
- `new CTGApiClient(baseUrl, config = {})`

Static factory:
- `static init(baseUrl, config = {})`
- Returns `new this(baseUrl, config)`.

Canonical request primitive:
- `static async request(options)`

Instance convenience methods:
- `async get(pathOrUrl, options = {})`
- `async post(pathOrUrl, options = {})`
- `async put(pathOrUrl, options = {})`
- `async patch(pathOrUrl, options = {})`
- `async delete(pathOrUrl, options = {})`
- `async upload(pathOrUrl, options = {})`

Instance state management:
- `setToken(token)`
- `clearToken()`
- `getToken()`
- `setHeader(name, value)`
- `setHeaders(headers)`
- `removeHeader(name)`

Mutator methods above return `this` for chaining except `getToken()`, which returns the current token or `null`.

### `CTGError`

Constructor:
- `new CTGError(typeOrCode, msg, data = {})`

Public properties:
- `name` = `CTGError`
- `type` string symbolic name such as `INVALID_URL`
- `code` numeric code such as `3001`
- `msg` string
- `data` plain object with redacted diagnostic metadata

Public methods:
- `on(type, handler)`
- `otherwise(handler)`

`type` accepted by `.on(...)` is the symbolic error name string.

## Constructor and Configuration Realization

`baseUrl`:
- Required.
- Must be a string accepted by the WHATWG `URL` constructor.
- Invalid base URLs fail during construction with `CTGError('INVALID_URL', ...)`.

`config` fields:
- `timeout` number in milliseconds, default `30000`
- `headers` object of default request headers
- `allowedSchemes` optional array of lowercase scheme names without trailing `:`
- `allowedHosts` optional array of normalized hostnames
- `maxResponseBytes` optional positive integer
- `userAgent` optional string override; default remains `CTGAPIClient/1.0`

This spec uses camelCase configuration names in JavaScript while preserving the design semantics of `allowed_schemes`, `allowed_hosts`, and `max_response_bytes`.

## Request Primitive Realization

### `CTGApiClient.request(options)` input contract

`options` must be an object with:
- `baseUrl` required string
- `method` required string
- `target` required string or `URL`
- `timeout` optional number in milliseconds
- `headers` optional plain object of header values
- `body` optional plain JavaScript value
- `token` optional bearer token string
- `allowedSchemes` optional array
- `allowedHosts` optional array
- `maxResponseBytes` optional integer
- `userAgent` optional string
- `signal` optional `AbortSignal`

All instance convenience methods must call this static method and must not perform independent transport.

### Convenience method delegation

- `get`, `post`, `put`, `patch`, and `delete` call `request(...)` with the corresponding uppercase method.
- `upload` calls `request(...)` with method defaulting to `POST` unless the caller explicitly provides another allowed method in `options.method`.
- `upload` does not define a separate transport pathway; it only supplies `body` and method defaults before delegation.

## URL Resolution and Target Restrictions

Traceability: realizes design sections "URL resolution" and security allowlists.

Resolution rules:
- If `target` is an absolute URL string or `URL` instance, use it directly.
- Otherwise resolve it against `baseUrl` using `new URL(target, baseUrl)`.
- URL validation occurs before any transport attempt.

Restriction checks:
- Normalize scheme to lowercase without `:` before comparing to `allowedSchemes`.
- Normalize hostname with `url.hostname.toLowerCase()` before comparing to `allowedHosts`.
- A disallowed or invalid resolved URL throws `CTGError('INVALID_URL', ...)` before transport.

This spec does not require DNS lookups or IP-range blocking in the JavaScript layer, but it preserves the design's guidance that implementations used for SSRF defense should reject internal or link-local targets when the hosting environment makes that check available.

## Method Validation

Allowed methods:
- `GET`
- `POST`
- `PUT`
- `PATCH`
- `DELETE`
- `HEAD`
- `OPTIONS`

Validation behavior:
- Accept case-insensitive method input.
- Normalize to uppercase before any later processing.
- Reject unknown methods with `CTGError('INVALID_METHOD', ...)` before transport.

## Header Model

### Input and storage shape

Default headers and per-request headers are plain JavaScript objects keyed by header name strings.

### Validation

- Header names must match RFC 7230 token grammar.
- Use a JavaScript regex equivalent of the token grammar for validation.
- Invalid names throw `CTGError('INVALID_HEADER', ...)`.

### Sanitization

- Header values are stringified as needed.
- Carriage return, line feed, and null characters are stripped from values before merge and send.
- Sanitization is silent.

### Merge precedence

Header merge order, lowest to highest:
1. automatic headers
2. client default headers
3. per-request headers

Automatic headers in this spec are:
- `authorization` from the bearer token when present
- `user-agent` with configured/default value when not already supplied by a higher layer
- `content-type` for JSON bodies only when not already supplied by a higher layer

Header name comparison is case-insensitive. The effective outgoing header map should preserve only one value per header name after override resolution.

## Token and Header Management Realization

- `setToken(token)` stores the exact token string and returns `this`.
- `clearToken()` removes the token and returns `this`.
- `getToken()` returns the stored token or `null`.
- `setHeader(name, value)` validates and stores one default header under case-insensitive semantics, returning `this`.
- `setHeaders(headers)` applies `setHeader` for each own property and returns `this`.
- `removeHeader(name)` removes the matching default header case-insensitively and returns `this`.

When automatic token injection is active, the client sends `Authorization: Bearer <token>` unless a higher-priority header layer overrides that header.

## Request Body and Multipart Realization

Traceability: realizes design "Request body handling", "Body format selection", and "Upload support".

### Accepted body categories

For non-multipart JSON requests, `body` may be any JSON-serializable JavaScript value.

For multipart detection, a top-level value counts as a file reference when it is one of:
- a string treated as a local file path
- a `Buffer`
- a `Uint8Array`
- a `Blob`
- a `File`
- an object of shape `{ source, filename?, contentType? }` where `source` is one of the file-source types above

The top-level body for multipart must be a plain object. Nested file references inside nested objects or arrays are invalid and must throw `CTGError('INVALID_BODY', ...)` before transport.

### Body format selection

- If any top-level body field is a file reference, encode as multipart.
- Otherwise encode as JSON.

### JSON behavior

- Encode with `JSON.stringify`.
- If encoding throws or produces `undefined` for the entire request body, fail with `CTGError('INVALID_BODY', ...)`.
- Auto-set `Content-Type: application/json` only when the caller did not already supply a `Content-Type` header in any case form.

### Multipart behavior

- Build a `FormData` instance.
- For string file paths, load the file asynchronously from disk before transport and append as a `Blob`/`File`-compatible part using the file basename as the default filename.
- For `Buffer`/`Uint8Array`, append binary content with filename defaulting to `file` unless an explicit filename is supplied through the wrapper object.
- For `Blob`/`File`, append directly, preserving the `File` name when available.
- Non-file top-level fields in a multipart body are appended as string values, except `null` which is appended as the string `null`.
- Do not manually set the multipart `Content-Type`; allow the runtime to generate boundary details.
- If an upload helper is invoked without any usable file-reference field in the body, fail with `CTGError('REQUEST_FAILED', ...)`.
- Missing files, unreadable file paths, or multipart assembly failures fail with `CTGError('REQUEST_FAILED', ...)` unless the failure is specifically due to invalid body shape, which remains `INVALID_BODY`.

## Timeout and Cancellation Handling

Traceability: realizes deferred design item for async representation and cancellation integration.

- Transport uses `AbortController`.
- Every request creates an internal timeout timer based on the effective timeout.
- If `options.signal` is supplied, the request must listen to both the caller signal and the internal timeout signal.
- Internal timeout expiration aborts the fetch and must throw `CTGError('TIMEOUT', ...)`.
- Caller-triggered cancellation aborts the fetch and must throw `CTGError('REQUEST_FAILED', ...)` with data indicating that the request was aborted externally.
- Validation failures still occur before any cancellation-sensitive transport begins.

The effective timeout is chosen in this order:
1. `options.timeout`
2. client instance timeout
3. default `30000`

## Transport Library Usage and Security Defaults

Traceability: realizes design security defaults and deferred transport-library selection.

Transport selection:
- Use the runtime global `fetch` API.
- Configure transport behavior so redirects are not followed by default by sending `redirect: 'manual'`.

Required defaults:
- TLS verification remains enabled by default.
- Redirect following is disabled by default.
- A default `User-Agent` is sent unless overridden by a higher-priority header layer.
- The implementation must not deliberately read ambient proxy environment variables as part of client behavior. If the chosen runtime transport honors them implicitly, the implementation must document that gap as non-conforming rather than silently relying on it.

## Response Realization

The resolved return value for every completed HTTP exchange is a plain object:

```js
{
  status: number,
  ok: boolean,
  headers: Record<string, string | string[]>,
  body: unknown
}
```

### Status and `ok`

- `status` is the numeric HTTP status.
- `ok` is `true` for 2xx responses and `false` otherwise.
- 4xx and 5xx responses return normally and do not throw.

### Response header normalization

- Lowercase all response header names.
- Combine duplicates with comma-joining except `set-cookie`, which must be an array of strings.
- Use `Headers` iteration for general headers and runtime-specific `getSetCookie()` access when available for `set-cookie` preservation.

### Response body parsing

- Read the response body as text.
- Attempt `JSON.parse(text)`.
- If parsing succeeds, return the parsed value.
- If parsing fails, return the raw text.
- Parsing failure for non-JSON content never throws.

If `maxResponseBytes` is configured, the implementation must enforce the limit on received body size before returning and throw `CTGError('REQUEST_FAILED', ...)` when exceeded.

## Error Model Realization

Traceability: realizes design "Error categories", "HTTP escalation pattern", and handler chaining.

### Error tables

Required exported symbolic names and numeric values:
- `CONNECTION_FAILED: 1001`
- `TIMEOUT: 1002`
- `DNS_FAILED: 1003`
- `SSL_ERROR: 1004`
- `REQUEST_FAILED: 2001`
- `INVALID_URL: 3001`
- `INVALID_METHOD: 3002`
- `INVALID_BODY: 3003`
- `INVALID_HEADER: 3004`
- `HTTP_ERROR: 4001`

The implementation must support constructing `CTGError` by symbolic name or numeric code. Unknown names/codes throw native `TypeError`.

### `CTGError` behavior

- `CTGError` extends native `Error`.
- `message` and `msg` both contain the supplied human-readable string.
- `data` defaults to `{}`.
- Diagnostic `data` must redact `authorization`, `cookie`, bearer-token substrings, and URL credentials when present.

### Handler chaining

- `.on(type, handler)` executes `handler(this)` immediately when `this.type === type` and no prior `.on(...)` has matched.
- `.on(...)` returns `this`.
- `.otherwise(handler)` executes immediately only if no prior `.on(...)` matched, then returns `this`.
- This API is intended for already-created errors, not deferred event registration.

### HTTP escalation pattern

To preserve the design's non-throwing HTTP behavior, the client itself does not throw on 4xx/5xx. Callers may convert a non-OK response to `new CTGError('HTTP_ERROR', 'HTTP request failed', { response })`.

## Transport Error Classification

The implementation must classify native fetch/network failures into the required `CTGError` categories using best-effort JavaScript runtime mapping:
- timeout generated by the client's internal timer -> `TIMEOUT`
- DNS resolution failures -> `DNS_FAILED`
- TLS/certificate failures -> `SSL_ERROR`
- other connection-establishment failures -> `CONNECTION_FAILED`
- other runtime aborts or request execution failures not covered above -> `REQUEST_FAILED`

Because JavaScript fetch error messages vary by runtime, classification may inspect known error names, causes, and codes, but the public thrown result must use the required CTG error types above.

## Module Layout

Recommended source layout:
- `src/ctg-error.js` for `CTGError`, `ERROR_TYPES`, and `ERROR_CODES`
- `src/ctg-api-client.js` for `CTGApiClient`
- `src/index.js` for public exports

This layout is a recommendation for clarity; tests should target the public module entrypoint rather than private helpers.

## Test Target and Testing Expectations

The next stage should generate JavaScript tests against the public module entrypoint with emphasis on:
- constructor validation and late-bound `init`
- request-method validation and uppercase normalization
- absolute vs relative URL resolution
- case-insensitive header validation and merge precedence
- token override behavior
- JSON body encoding and `Content-Type` auto-injection
- multipart detection from top-level file-reference values only
- rejection of nested file references
- timeout vs external cancellation classification
- non-throwing 4xx/5xx responses
- response header normalization including `set-cookie`
- JSON parse fallback to raw text
- `CTGError` lookup, redaction, and `.on`/`.otherwise` semantics
- redirect default behavior and response-size cap enforcement

## Deferred Items / Blocking Surfaced Questions

None from current workspace material.

## Judgment Calls / Rationale

1. Node.js fetch baseline
   - Decision: target Node.js 20+ and global WHATWG APIs instead of selecting an external HTTP dependency.
   - Alternative considered: require `undici` or another explicit transport package.
   - Rationale: the project asks for a minimal JavaScript realization without added dependencies when the runtime already provides the needed primitives.

2. CamelCase JavaScript config names
   - Decision: realize optional security controls as `allowedSchemes`, `allowedHosts`, and `maxResponseBytes`.
   - Alternative considered: preserve snake_case names verbatim.
   - Rationale: JavaScript public APIs should follow normal camelCase conventions while preserving semantic traceability to the design doc.

3. Caller cancellation classification
   - Decision: classify caller-triggered aborts as `REQUEST_FAILED` while reserving `TIMEOUT` for the client's own timeout path.
   - Alternative considered: classify every abort as `TIMEOUT` or expose native `AbortError`.
   - Rationale: this keeps timeout semantics specific and still preserves the design rule that transport/execution failures surface as typed CTG errors.

4. JavaScript file-source set
   - Decision: support path strings, `Buffer`, `Uint8Array`, `Blob`, `File`, and a small wrapper object for filename/content-type metadata.
   - Alternative considered: support only `File`/`Blob` or require streams.
   - Rationale: this covers the natural Node.js file-source shapes needed for a practical minimal client without forcing stream-first complexity into the compatibility contract.

5. Response parsing algorithm
   - Decision: read response text and always attempt `JSON.parse` before falling back to raw text.
   - Alternative considered: gate parsing attempts on `Content-Type` or heuristic prefix checks.
   - Rationale: the design defers the exact parsing-attempt algorithm, and unconditional parse-then-fallback most directly preserves the promised external behavior.
