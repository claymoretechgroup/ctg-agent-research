import path from 'node:path';
import { promises as fs } from 'node:fs';

import { CTGError } from './ctg-error.js';

const DEFAULT_TIMEOUT = 30000;
const DEFAULT_USER_AGENT = 'CTGAPIClient/1.0';
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const SSL_ERROR_CODES = new Set([
  'CERT_HAS_EXPIRED',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
  'ERR_TLS_CERT_ALTNAME_INVALID',
  'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE'
]);
const CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ECONNABORTED', 'EHOSTUNREACH', 'ENETUNREACH']);

function isPlainObject(value) {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function sanitizeHeaderValue(value) {
  return String(value).replace(/[\r\n\0]/g, '');
}

function normalizeHeaderEntries(headers = {}) {
  if (!isPlainObject(headers)) {
    throw new CTGError('INVALID_HEADER', 'Headers must be a plain object', { headers });
  }

  const normalized = new Map();
  for (const [rawName, rawValue] of Object.entries(headers)) {
    if (!HEADER_NAME_PATTERN.test(rawName)) {
      throw new CTGError('INVALID_HEADER', 'Invalid header name', { header: rawName });
    }

    normalized.set(rawName.toLowerCase(), {
      name: rawName.toLowerCase(),
      value: sanitizeHeaderValue(rawValue)
    });
  }

  return normalized;
}

function mergeHeaderMaps(...maps) {
  const merged = new Map();
  for (const map of maps) {
    for (const [name, entry] of map.entries()) {
      merged.set(name, entry);
    }
  }
  return Object.fromEntries(Array.from(merged.values(), ({ name, value }) => [name, value]));
}

function normalizeMethod(method) {
  const upper = String(method).toUpperCase();
  if (!ALLOWED_METHODS.has(upper)) {
    throw new CTGError('INVALID_METHOD', 'Invalid HTTP method', { method });
  }
  return upper;
}

function resolveBaseUrl(baseUrl) {
  try {
    return new URL(baseUrl);
  } catch {
    throw new CTGError('INVALID_URL', 'Invalid base URL', { baseUrl });
  }
}

function resolveTargetUrl(baseUrl, target) {
  try {
    if (target instanceof URL) {
      return new URL(target.toString());
    }

    return new URL(String(target), baseUrl);
  } catch {
    throw new CTGError('INVALID_URL', 'Invalid request URL', { baseUrl, target: String(target) });
  }
}

function enforceUrlRestrictions(url, allowedSchemes, allowedHosts) {
  if (allowedSchemes) {
    const scheme = url.protocol.slice(0, -1).toLowerCase();
    if (!allowedSchemes.map((value) => String(value).toLowerCase()).includes(scheme)) {
      throw new CTGError('INVALID_URL', 'Resolved URL scheme is not allowed', { url: url.toString(), allowedSchemes });
    }
  }

  if (allowedHosts) {
    const hostname = url.hostname.toLowerCase();
    if (!allowedHosts.map((value) => String(value).toLowerCase()).includes(hostname)) {
      throw new CTGError('INVALID_URL', 'Resolved URL host is not allowed', { url: url.toString(), allowedHosts });
    }
  }
}

function isBlobLike(value) {
  return typeof Blob !== 'undefined' && value instanceof Blob;
}

function isFileLike(value) {
  return typeof File !== 'undefined' && value instanceof File;
}

function isTypedBinary(value) {
  return Buffer.isBuffer(value) || value instanceof Uint8Array;
}

function isMultipartWrapper(value) {
  return isPlainObject(value) && Object.hasOwn(value, 'source');
}

async function isFilePathReference(value) {
  if (typeof value !== 'string') {
    return false;
  }

  try {
    const stat = await fs.stat(value);
    return stat.isFile();
  } catch {
    return false;
  }
}

function isFileReference(value) {
  return isTypedBinary(value) || isBlobLike(value) || isFileLike(value) || isMultipartWrapper(value);
}

function containsNestedFileReference(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object') {
    return false;
  }

  if (seen.has(value)) {
    return false;
  }
  seen.add(value);

  if (isFileReference(value)) {
    return true;
  }

  if (Array.isArray(value)) {
    return value.some((item) => containsNestedFileReference(item, seen));
  }

  return Object.values(value).some((item) => containsNestedFileReference(item, seen));
}

async function createFilePart(fileValue) {
  if (isMultipartWrapper(fileValue)) {
    const part = await createFilePart(fileValue.source);
    return {
      blob: fileValue.contentType ? new Blob([await part.blob.arrayBuffer()], { type: fileValue.contentType }) : part.blob,
      filename: fileValue.filename ?? part.filename
    };
  }

  if (typeof fileValue === 'string') {
    try {
      const content = await fs.readFile(fileValue);
      return {
        blob: new Blob([content]),
        filename: path.basename(fileValue)
      };
    } catch (error) {
      throw new CTGError('REQUEST_FAILED', 'Failed to read multipart file path', {
        path: fileValue,
        cause: error?.message ?? String(error)
      });
    }
  }

  if (Buffer.isBuffer(fileValue)) {
    return { blob: new Blob([fileValue]), filename: 'file' };
  }

  if (fileValue instanceof Uint8Array) {
    return { blob: new Blob([fileValue]), filename: 'file' };
  }

  if (isFileLike(fileValue)) {
    return { blob: fileValue, filename: fileValue.name };
  }

  if (isBlobLike(fileValue)) {
    return { blob: fileValue, filename: 'file' };
  }

  throw new CTGError('INVALID_BODY', 'Unsupported multipart file source', { body: fileValue });
}

async function buildRequestBody(body, headers, { requireMultipart = false } = {}) {
  if (body === undefined) {
    throw new CTGError('INVALID_BODY', 'Request body is not JSON-serializable', { body });
  }

  if (isPlainObject(body)) {
    for (const value of Object.values(body)) {
      if (value && typeof value === 'object' && !isFileReference(value) && containsNestedFileReference(value)) {
        throw new CTGError('INVALID_BODY', 'Nested file references are not allowed', { body });
      }
      if (Array.isArray(value) && containsNestedFileReference(value)) {
        throw new CTGError('INVALID_BODY', 'Nested file references are not allowed', { body });
      }
    }

    const multipartEntries = [];
    for (const [key, value] of Object.entries(body)) {
      if (isFileReference(value) || await isFilePathReference(value)) {
        multipartEntries.push([key, value]);
      }
    }

    if (multipartEntries.length > 0) {
      const multipartKeys = new Set(multipartEntries.map(([key]) => key));
      const formData = new FormData();
      for (const [key, value] of Object.entries(body)) {
        if (multipartKeys.has(key)) {
          const { blob, filename } = await createFilePart(value);
          formData.append(key, blob, filename);
        } else {
          formData.append(key, value === null ? 'null' : String(value));
        }
      }
      return { body: formData, multipart: true };
    }

    if (requireMultipart) {
      throw new CTGError('REQUEST_FAILED', 'Upload requires at least one file field', { body });
    }
  } else if (requireMultipart) {
    throw new CTGError('REQUEST_FAILED', 'Upload requires a plain object body with a file field', { body });
  }

  try {
    const encoded = JSON.stringify(body);
    if (encoded === undefined) {
      throw new Error('undefined JSON payload');
    }

    if (!headers.has('content-type')) {
      headers.set('content-type', {
        name: 'content-type',
        value: 'application/json'
      });
    }

    return { body: encoded, multipart: false };
  } catch {
    throw new CTGError('INVALID_BODY', 'Request body is not JSON-serializable', { body });
  }
}

function createCombinedSignal(timeout, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('timeout'));
  }, timeout);

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason ?? new DOMException('Aborted', 'AbortError'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  return { signal: controller.signal, cleanup, didTimeout: () => timedOut };
}

function collectErrorCode(error) {
  return error?.cause?.code ?? error?.code ?? error?.cause?.cause?.code;
}

function classifyTransportError(error, didTimeout, externalSignal) {
  if (didTimeout()) {
    return new CTGError('TIMEOUT', 'Request timed out', {});
  }

  if (externalSignal?.aborted || error?.name === 'AbortError') {
    return new CTGError('REQUEST_FAILED', 'Request was aborted', { aborted: true });
  }

  const code = collectErrorCode(error);
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new CTGError('DNS_FAILED', 'DNS resolution failed', { code });
  }

  if (SSL_ERROR_CODES.has(code) || String(error?.message ?? '').toLowerCase().includes('certificate')) {
    return new CTGError('SSL_ERROR', 'TLS handshake failed', { code });
  }

  if (CONNECTION_ERROR_CODES.has(code)) {
    return new CTGError('CONNECTION_FAILED', 'Connection failed', { code });
  }

  return new CTGError('REQUEST_FAILED', 'Request execution failed', {
    code,
    cause: error?.message ?? String(error)
  });
}

async function readResponseBody(response, maxResponseBytes) {
  const hasByteLimit = Number.isInteger(maxResponseBytes) && maxResponseBytes > 0;
  let text;

  if (hasByteLimit && response?.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const chunks = [];
    let size = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }

        size += value.byteLength;
        if (size > maxResponseBytes) {
          await reader.cancel();
          throw new CTGError('REQUEST_FAILED', 'Response body exceeded configured byte limit', {
            size,
            maxResponseBytes
          });
        }

        chunks.push(decoder.decode(value, { stream: true }));
      }

      chunks.push(decoder.decode());
      text = chunks.join('');
    } finally {
      reader.releaseLock();
    }
  } else {
    text = await response.text();
    if (hasByteLimit) {
      const size = Buffer.byteLength(text);
      if (size > maxResponseBytes) {
        throw new CTGError('REQUEST_FAILED', 'Response body exceeded configured byte limit', {
          size,
          maxResponseBytes
        });
      }
    }
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function normalizeResponseHeaders(headers) {
  const normalized = {};
  for (const [name, value] of headers) {
    const key = name.toLowerCase();
    if (key === 'set-cookie') {
      continue;
    }

    if (Object.hasOwn(normalized, key)) {
      normalized[key] = `${normalized[key]}, ${value}`;
    } else {
      normalized[key] = value;
    }
  }

  if (typeof headers.getSetCookie === 'function') {
    const setCookie = headers.getSetCookie();
    if (setCookie.length > 0) {
      normalized['set-cookie'] = setCookie;
    }
  }

  return normalized;
}

class CTGApiClient {
  constructor(baseUrl, config = {}) {
    this.baseUrl = resolveBaseUrl(baseUrl).toString();
    this.timeout = config.timeout ?? DEFAULT_TIMEOUT;
    this.allowedSchemes = config.allowedSchemes;
    this.allowedHosts = config.allowedHosts;
    this.maxResponseBytes = config.maxResponseBytes;
    this.userAgent = config.userAgent ?? DEFAULT_USER_AGENT;
    this.token = null;
    this.defaultHeaders = normalizeHeaderEntries(config.headers ?? {});
  }

  static init(baseUrl, config = {}) {
    return new this(baseUrl, config);
  }

  static async request(options) {
    const {
      baseUrl,
      target,
      method,
      timeout = DEFAULT_TIMEOUT,
      headers = {},
      body,
      token = null,
      allowedSchemes,
      allowedHosts,
      maxResponseBytes,
      userAgent = DEFAULT_USER_AGENT,
      signal,
      requireMultipart = false
    } = options;

    const resolvedBaseUrl = resolveBaseUrl(baseUrl).toString();
    const normalizedMethod = normalizeMethod(method);
    const url = resolveTargetUrl(resolvedBaseUrl, target);
    enforceUrlRestrictions(url, allowedSchemes, allowedHosts);

    const automaticHeaders = new Map();
    if (token !== null && token !== undefined) {
      automaticHeaders.set('authorization', {
        name: 'authorization',
        value: `Bearer ${token}`
      });
    }
    automaticHeaders.set('user-agent', {
      name: 'user-agent',
      value: sanitizeHeaderValue(userAgent)
    });

    const requestHeaders = normalizeHeaderEntries(headers);
    const workingHeaders = new Map([...automaticHeaders.entries(), ...requestHeaders.entries()]);

    let resolvedBody;
    if (Object.hasOwn(options, 'body')) {
      const built = await buildRequestBody(body, workingHeaders, { requireMultipart });
      resolvedBody = built.body;
      if (built.multipart) {
        workingHeaders.delete('content-type');
      }
    }

    const combined = createCombinedSignal(timeout, signal);
    try {
      const response = await fetch(url, {
        method: normalizedMethod,
        headers: mergeHeaderMaps(workingHeaders),
        body: resolvedBody,
        signal: combined.signal,
        redirect: 'manual'
      });

      return {
        status: response.status,
        ok: response.ok,
        headers: normalizeResponseHeaders(response.headers),
        body: await readResponseBody(response, maxResponseBytes)
      };
    } catch (error) {
      throw classifyTransportError(error, combined.didTimeout, signal);
    } finally {
      combined.cleanup();
    }
  }

  async #requestWithMethod(method, pathOrUrl, options = {}) {
    const requestOptions = {
      baseUrl: this.baseUrl,
      target: pathOrUrl,
      method,
      timeout: options.timeout ?? this.timeout,
      headers: mergeHeaderMaps(this.defaultHeaders, normalizeHeaderEntries(options.headers ?? {})),
      token: this.token,
      allowedSchemes: options.allowedSchemes ?? this.allowedSchemes,
      allowedHosts: options.allowedHosts ?? this.allowedHosts,
      maxResponseBytes: options.maxResponseBytes ?? this.maxResponseBytes,
      userAgent: options.userAgent ?? this.userAgent,
      signal: options.signal,
      requireMultipart: options.requireMultipart ?? false
    };

    if (Object.hasOwn(options, 'body')) {
      requestOptions.body = options.body;
    }

    return this.constructor.request(requestOptions);
  }

  get(pathOrUrl, options = {}) {
    return this.#requestWithMethod('GET', pathOrUrl, options);
  }

  post(pathOrUrl, options = {}) {
    return this.#requestWithMethod('POST', pathOrUrl, options);
  }

  put(pathOrUrl, options = {}) {
    return this.#requestWithMethod('PUT', pathOrUrl, options);
  }

  patch(pathOrUrl, options = {}) {
    return this.#requestWithMethod('PATCH', pathOrUrl, options);
  }

  delete(pathOrUrl, options = {}) {
    return this.#requestWithMethod('DELETE', pathOrUrl, options);
  }

  upload(pathOrUrl, options = {}) {
    return this.#requestWithMethod(options.method ?? 'POST', pathOrUrl, {
      ...options,
      requireMultipart: true
    });
  }

  setToken(token) {
    this.token = token;
    return this;
  }

  clearToken() {
    this.token = null;
    return this;
  }

  getToken() {
    return this.token;
  }

  setHeader(name, value) {
    const normalized = normalizeHeaderEntries({ [name]: value });
    for (const [headerName, entry] of normalized.entries()) {
      this.defaultHeaders.set(headerName, entry);
    }
    return this;
  }

  setHeaders(headers) {
    const normalized = normalizeHeaderEntries(headers);
    for (const [headerName, entry] of normalized.entries()) {
      this.defaultHeaders.set(headerName, entry);
    }
    return this;
  }

  removeHeader(name) {
    this.defaultHeaders.delete(String(name).toLowerCase());
    return this;
  }
}

export { CTGApiClient };
