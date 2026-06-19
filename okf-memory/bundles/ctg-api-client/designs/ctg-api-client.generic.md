---
type: Design Doc
title: CTG API Client — language-agnostic design
description: The workspace now contains the canonical design document at workspace/ctg-api-client.design.md covering the required API, execution primitive, validation rules, error model, response shape, security defaults, and out-of-scope behavior. It records judgment calls and is ready for the language-specific spec stage.
derived_from: /briefs/ctg-api-client.md
produced_by: write_design_doc
run_id: run_001
tags: [api-client, design]
timestamp: 2026-06-18T01:00:00.000Z
---

# CTG API Client Design

## Overview / Purpose

CTG API Client is a minimal, language-agnostic HTTP client defined by behavior rather than implementation structure. Its purpose is to provide a small, compatibility-focused contract that can be reimplemented in any language while preserving the same request execution rules, validation behavior, error model, response shape, and security defaults.

The client is intentionally narrow. If an API, behavior, or extension is not defined in this document, it is not part of the required compatibility surface.

## Scope

In scope:
- client construction from a base URL and optional configuration
- one canonical request execution primitive
- convenience methods that delegate to that primitive
- deterministic URL construction and header merge behavior
- JSON and multipart request body handling
- typed transport, request, validation, and HTTP-escalation errors
- normalized response shape
- baseline security defaults and optional endpoint restriction controls
- a conformance-oriented compatibility contract for cross-language reimplementation

Out of scope:
- cookie management
- retry or backoff behavior
- rate limiting
- response caching
- streaming request or response APIs
- WebSockets
- OAuth flows
- interceptors or middleware
- automatic redirect following by default
- any implementation-specific internal architecture beyond what is required to preserve the external behavior in this document

## Core Concepts

### Client

A client instance represents:
- a base URL
- a total request timeout setting
- default headers managed by the client
- an optional bearer token used for automatic authorization header injection
- optional target restrictions such as allowed schemes and allowed hosts
- optional response size limit controls

### Canonical request primitive

There is exactly one required execution primitive: `request`.

All HTTP I/O must conceptually pass through this primitive so that validation, body encoding, header merging, response normalization, and transport error classification are applied consistently.

### Convenience methods

The client exposes convenience methods for common HTTP verbs and upload behavior. These methods do not define separate semantics; they construct inputs and delegate to the canonical request primitive.

Required convenience coverage:
- GET
- POST
- PUT
- PATCH
- DELETE
- upload

The primitive itself must also accept HEAD and OPTIONS.

### Error object

The client defines a typed error object carrying at least:
- `type`
- `code`
- `msg`
- `data`

The error system supports bidirectional lookup between symbolic names and numeric codes.

### Response object

All successful HTTP exchanges, including HTTP 4xx and 5xx responses, return a response object with exactly these semantic fields:
- `status`: HTTP status code
- `ok`: true for successful HTTP status classes, false otherwise
- `headers`: normalized response headers
- `body`: parsed response body

## Public API Contract

## Construction

The client must support:
- direct construction from `baseUrl` and optional configuration
- a static factory that creates an instance using late binding semantics so subtype-aware construction remains possible in implementations that support subtyping

Configuration includes:
- `timeout`: total wall-clock timeout for a request, default 30 seconds
- `headers`: initial default headers
- optional security-related controls described later in this document

## Request primitive

The request primitive must accept enough information to perform an HTTP request against either an absolute target or a path resolved against the client base URL.

Required primitive capabilities:
- validate the HTTP method against the allowed set
- resolve the target URL deterministically
- merge automatic, default, and per-request headers in the required precedence order
- choose request body encoding according to the body rules in this document
- perform the transport operation
- normalize the response into the required response shape
- throw typed errors for transport and validation failures
- return normally for HTTP responses, including 4xx and 5xx

## Header and token management

The client must support:
- setting a bearer token
- clearing the bearer token
- retrieving the current bearer token
- setting one default header
- setting multiple default headers
- removing a default header

Header management operations are chainable where the host language naturally supports chaining.

### Header merge precedence

Header merging has three semantic layers, from lowest to highest priority:
1. automatic headers generated by the client, including bearer token authorization
2. client default headers
3. per-request headers

Higher-priority layers override lower-priority layers on a case-insensitive header-name basis.

## Upload support

The client must support multipart uploads using whatever file source representation is natural to the implementation runtime, such as file path, bytes, or stream.

Upload behavior is still governed by the same canonical request primitive. Multipart is a body-format outcome, not a separate transport pathway.

## Behavioral Model

## URL resolution

The client combines the base URL with request-specific paths using deterministic URL construction rules. Invalid or disallowed targets must fail before transport begins.

Where optional allowlists are configured:
- requests whose scheme is not in `allowed_schemes` must fail with `INVALID_URL`
- requests whose host is not in `allowed_hosts` must fail with `INVALID_URL`

Implementations should normalize internationalized domain names before allowlist checks.

Guidance for secure implementations includes rejecting link-local and internal IP targets when callers rely on allowlists for SSRF protection.

## Method validation

Allowed methods are restricted to:
- GET
- POST
- PUT
- PATCH
- DELETE
- HEAD
- OPTIONS

Validation is case-insensitive at the API boundary. Internally, the method is normalized to uppercase before further processing.

Use of a method outside the allowlist must fail with `INVALID_METHOD` before transport begins.

## Header validation and normalization

Header names must satisfy the RFC 7230 token grammar.

Invalid header names must fail with `INVALID_HEADER`.

Header values are sanitized by stripping carriage return, line feed, and null characters. This sanitization is silent and does not itself raise an error.

Case-insensitive matching governs header merge and override behavior.

## Request body handling

The client supports two body formats:
- JSON-encoded request body
- multipart body for file upload scenarios

### Body format selection

If any top-level body value is a file reference, the request body must be sent as multipart.

Otherwise, the body must be JSON-encoded.

Nested file references are invalid and must fail with `INVALID_BODY`.

### Content-Type behavior

When the client JSON-encodes the body, it must automatically set `Content-Type: application/json` unless the caller has already supplied a Content-Type header, compared case-insensitively.

When the body is multipart, the implementation must allow the runtime or multipart encoder to produce the appropriate multipart content type details.

### Body encoding failure

If the body cannot be encoded as required, the request must fail with `INVALID_BODY`.

### Missing upload source

If an upload operation is invoked without a usable file source, the request must fail with `REQUEST_FAILED`.

## Response handling

## Response status behavior

HTTP responses do not throw solely because the status is non-success.

A 4xx or 5xx response must return normally with:
- the received HTTP status
- `ok: false`
- normalized headers
- a parsed body according to the rules below

## Response header normalization

Response header names are lowercased.

Duplicate response headers are combined using comma joining in accordance with RFC 7230, except `set-cookie`, which must be preserved as a list of values.

## Response body parsing

The client attempts to decode the response body as JSON when possible.

If JSON decoding succeeds, `body` contains the decoded value.

If JSON decoding does not succeed, `body` contains the raw response text.

Failure to parse non-JSON content must not throw.

## Error and Failure Semantics

## Rule: transport errors throw, HTTP errors do not

Transport and validation failures are exceptional and must throw typed errors.

HTTP responses, including 4xx and 5xx, are part of the normal return path and must not throw by default.

## Error categories

Required error categories:
- 1xxx transport errors
- 2xxx request execution errors
- 3xxx validation errors
- 4xxx HTTP escalation errors

Required named codes:
- `CONNECTION_FAILED` in transport errors
- `TIMEOUT` in transport errors
- `DNS_FAILED` in transport errors
- `SSL_ERROR` in transport errors
- `REQUEST_FAILED` in request execution errors
- `INVALID_URL` in validation errors
- `INVALID_METHOD` in validation errors
- `INVALID_BODY` in validation errors
- `INVALID_HEADER` in validation errors
- `HTTP_ERROR` in HTTP escalation errors

Unknown symbolic names or numeric codes supplied to the error constructor must fail immediately with the host runtime's native argument error.

## HTTP escalation pattern

The design intentionally separates transport failure from application-level HTTP failure.

Callers that want HTTP 4xx and 5xx to participate in the same error-handling flow as thrown transport errors may wrap a non-OK response in an `HTTP_ERROR` typed error. This pattern is part of the compatibility contract even though the client does not automatically throw on non-OK HTTP status codes.

## Error handler chaining

The typed error object supports:
- `.on(type, handler)` to register a handler for a specific error type
- `.otherwise(handler)` as a catch-all

Only the first matching `.on` handler fires. `.otherwise` runs only when no prior typed handler matched.

## Error data safety

Error metadata must exclude sensitive headers by default, especially `Authorization` and `Cookie`.

Implementations should also redact bearer tokens, URL credentials, and sensitive request-body snippets from diagnostic data.

## Security and Operational Constraints

Required defaults:
- TLS certificate verification is enabled by default
- redirects are not followed by default
- a default User-Agent is sent for server-side traceability
- ambient system proxy environment variables are not honored by default

If an implementation offers optional redirect following, it must:
- default to disabled
- strip `Authorization` and `Cookie` on cross-origin redirects
- cap redirect depth at 5

Optional `max_response_bytes` may be provided to cap response size. If the cap is exceeded, the request must fail with `REQUEST_FAILED`.

## Compatibility Contract

A conforming implementation must preserve the externally visible behavior defined in this document regardless of language, framework, or internal architecture.

Conformance is defined against this design document, not against any reference implementation internals.

Implementations may add extensions, such as more timeout controls, additional file-source types, or optional redirect-following, only if those extensions do not change the default behavior of the required contract.

## Deferred Language-Specific Decisions

The following are intentionally deferred to the language-specific spec stage:
- concrete method names and naming conventions where host-language style differs
- precise type syntax, generic syntax, or class/function structure
- concrete async return type representation for async runtimes
- exact file-source abstractions for each runtime
- specific HTTP transport library selection
- exact representation of chainable APIs in languages that do not idiomatically use method chaining
- the precise algorithm for deciding whether JSON parsing is attempted, provided the externally visible parsing behavior remains the same

## Open Questions / Surfaced Questions

None from the current source material.

## Judgment Calls / Rationale

1. Canonical primitive as semantic invariant
   - Decision: treat the single request primitive as a required semantic constraint, not merely an implementation suggestion.
   - Alternative considered: allow multiple independent transport entry points as long as their behavior converges.
   - Rationale: the source material defines one execution primitive as the core design idea and ties consistency of validation, encoding, and error classification directly to it.

2. HEAD and OPTIONS exposure
   - Decision: require HEAD and OPTIONS support at the primitive level but not require matching high-level convenience methods.
   - Alternative considered: require convenience methods for every allowed HTTP method.
   - Rationale: the source material explicitly distinguishes common instance methods from primitive-level HEAD and OPTIONS support.

3. Upload modeled as body behavior rather than separate transport mode
   - Decision: define upload as multipart body handling within the same request contract.
   - Alternative considered: specify upload as a separate API surface with distinct semantics.
   - Rationale: the source material states that upload delegates into the same request pathway and exists to preserve shared validation and error behavior.

4. Sync-first and async-adaptable interpretation
   - Decision: preserve behavioral equivalence across sync and async runtimes while deferring concrete async mechanics.
   - Alternative considered: encode separate semantic tracks for sync and async implementations.
   - Rationale: the source material treats async adaptation as an implementation concern so long as validation order, cancellation model integration, and error semantics remain compatible.

5. Conformance target
   - Decision: state explicitly that this document, rather than any implementation internals, is the compatibility authority.
   - Alternative considered: treat a future reference implementation as the de facto arbiter.
   - Rationale: the source material makes strict design-doc-first compatibility a central policy.
