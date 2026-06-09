const ERROR_TYPES = Object.freeze({
  CONNECTION_FAILED: 1001,
  TIMEOUT: 1002,
  DNS_FAILED: 1003,
  SSL_ERROR: 1004,
  REQUEST_FAILED: 2001,
  INVALID_URL: 3001,
  INVALID_METHOD: 3002,
  INVALID_BODY: 3003,
  INVALID_HEADER: 3004,
  HTTP_ERROR: 4001
});

const ERROR_CODES = Object.freeze(
  Object.fromEntries(Object.entries(ERROR_TYPES).map(([type, code]) => [code, type]))
);

const SENSITIVE_KEYS = new Set(['authorization', 'cookie', 'token']);
const BEARER_PATTERN = /bearer\s+[^\s,;]+/gi;

function redactUrlCredentials(value) {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    const url = new URL(value);
    if (url.username || url.password) {
      url.username = '***';
      url.password = '';
      return url.toString();
    }
  } catch {
    // Non-URL strings are handled by token redaction below.
  }

  return value.replace(/:\/\/[^/@\s]+@/g, '://***@');
}

function redactString(value) {
  return redactUrlCredentials(value).replace(BEARER_PATTERN, '[REDACTED]');
}

function redactData(value, key, seen = new WeakMap()) {
  if (typeof value === 'string') {
    if (key && SENSITIVE_KEYS.has(String(key).toLowerCase())) {
      return '[REDACTED]';
    }

    const redacted = redactString(value);
    return redacted === value ? value : redacted;
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  if (seen.has(value)) {
    return seen.get(value);
  }

  if (Array.isArray(value)) {
    let changed = false;
    const clone = [];
    seen.set(value, clone);
    for (const item of value) {
      const redactedItem = redactData(item, undefined, seen);
      if (redactedItem !== item) {
        changed = true;
      }
      clone.push(redactedItem);
    }
    if (!changed) {
      seen.set(value, value);
      return value;
    }
    return clone;
  }

  let changed = false;
  const result = {};
  seen.set(value, result);
  for (const [entryKey, entryValue] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(entryKey.toLowerCase())) {
      result[entryKey] = '[REDACTED]';
      changed = true;
      continue;
    }

    const redactedEntryValue = redactData(entryValue, entryKey, seen);
    if (redactedEntryValue !== entryValue) {
      changed = true;
    }
    result[entryKey] = redactedEntryValue;
  }

  if (!changed) {
    seen.set(value, value);
    return value;
  }

  return result;
}

function resolveTypeAndCode(typeOrCode) {
  if (typeof typeOrCode === 'string') {
    const code = ERROR_TYPES[typeOrCode];
    if (!code) {
      throw new TypeError(`Unknown CTG error type: ${typeOrCode}`);
    }
    return { type: typeOrCode, code };
  }

  if (typeof typeOrCode === 'number') {
    const type = ERROR_CODES[typeOrCode];
    if (!type) {
      throw new TypeError(`Unknown CTG error code: ${typeOrCode}`);
    }
    return { type, code: typeOrCode };
  }

  throw new TypeError('CTGError requires a symbolic type or numeric code');
}

class CTGError extends Error {
  constructor(typeOrCode, msg, data = {}) {
    const { type, code } = resolveTypeAndCode(typeOrCode);
    super(msg);
    this.name = 'CTGError';
    this.type = type;
    this.code = code;
    this.msg = msg;
    this.data = redactData(data);
    this.#matched = false;
  }

  #matched;

  on(type, handler) {
    if (!this.#matched && this.type === type) {
      this.#matched = true;
      handler(this);
    }
    return this;
  }

  otherwise(handler) {
    if (!this.#matched) {
      handler(this);
    }
    return this;
  }
}

export { CTGError, ERROR_CODES, ERROR_TYPES };
