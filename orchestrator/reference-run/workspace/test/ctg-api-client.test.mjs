import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { promises as fs } from 'node:fs';

import { CTGApiClient, CTGError } from '../src/index.js';

const fixturePath = new URL('./fixtures/upload.txt', import.meta.url);

function makeResponse({ status = 200, headers = [], body = '' } = {}) {
  return new Response(body, { status, headers });
}

function makeResponseWithSetCookie({
  status = 200,
  headers = [],
  setCookie = [],
  body = ''
} = {}) {
  const baseHeaders = new Headers(headers);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: {
      [Symbol.iterator]: () => baseHeaders[Symbol.iterator](),
      entries: () => baseHeaders.entries(),
      get: (name) => baseHeaders.get(name),
      getSetCookie: () => setCookie.slice()
    },
    text: async () => body
  };
}

function getHeader(headers, name) {
  return new Headers(headers).get(name);
}

function installFetchStub(t, implementation) {
  const original = globalThis.fetch;
  globalThis.fetch = implementation;
  t.after(() => {
    globalThis.fetch = original;
  });
}

async function withTempFile(t, content = 'temp upload body') {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ctg-api-client-'));
  t.after(async () => {
    await fs.rm(dir, { recursive: true, force: true });
  });
  const filePath = path.join(dir, 'upload.txt');
  await fs.writeFile(filePath, content);
  return filePath;
}

// Judgment call: transport-shaping tests inspect fetch inputs because redirect mode,
// header precedence, and body encoding are part of the public compatibility contract.

test('constructor validates baseUrl and init preserves late binding', () => {
  class DerivedClient extends CTGApiClient {}

  assert.throws(() => new CTGApiClient('not a url'), (error) => {
    assert.ok(error instanceof CTGError);
    assert.equal(error.type, 'INVALID_URL');
    return true;
  });

  const instance = DerivedClient.init('https://api.example.com');
  assert.ok(instance instanceof DerivedClient);
});

test('request normalizes methods to uppercase and rejects unknown methods before transport', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: '{"ok":true}', headers: [['content-type', 'application/json']] });
  });

  const response = await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/v1/things',
    method: 'post'
  });

  assert.equal(response.ok, true);
  assert.equal(calls[0].init.method, 'POST');

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/v1/things',
      method: 'TRACE'
    }),
    (error) => {
      assert.ok(error instanceof CTGError);
      assert.equal(error.type, 'INVALID_METHOD');
      assert.equal(calls.length, 1);
      return true;
    }
  );
});

test('rejects invalid header names and silently strips CRLF and null bytes from values', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'ok' });
  });

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/x',
      method: 'GET',
      headers: { 'bad header': 'x' }
    }),
    (error) => {
      assert.equal(error.type, 'INVALID_HEADER');
      return true;
    }
  );

  await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/x',
    method: 'GET',
    headers: { 'x-note': 'line1\r\nline2\0tail' }
  });

  assert.equal(getHeader(calls[0].init.headers, 'x-note'), 'line1line2tail');
});

test('merges automatic, default, and per-request headers with case-insensitive override priority', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'ok' });
  });

  const client = new CTGApiClient('https://api.example.com', {
    headers: {
      authorization: 'Default token',
      'x-base': 'default',
      'user-agent': 'DefaultUA/2.0'
    }
  });
  client.setToken('real-token');

  await client.get('/items', {
    headers: {
      Authorization: 'Request token',
      'x-base': 'request',
      'X-Extra': 'request-only',
      'User-Agent': 'RequestUA/3.0'
    }
  });

  const headers = new Headers(calls[0].init.headers);
  assert.equal(headers.get('authorization'), 'Request token');
  assert.equal(headers.get('x-base'), 'request');
  assert.equal(headers.get('x-extra'), 'request-only');
  assert.equal(headers.get('user-agent'), 'RequestUA/3.0');
});

test('injects bearer authorization only when higher-priority headers do not override it', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'ok' });
  });

  const client = new CTGApiClient('https://api.example.com');
  assert.equal(client.getToken(), null);
  assert.equal(client.setToken('abc123'), client);
  assert.equal(client.getToken(), 'abc123');

  await client.get('/a');
  assert.equal(getHeader(calls[0].init.headers, 'authorization'), 'Bearer abc123');

  await client.get('/b', {
    headers: {
      authorization: 'Override token'
    }
  });
  assert.equal(getHeader(calls[1].init.headers, 'authorization'), 'Override token');

  assert.equal(client.clearToken(), client);
  assert.equal(client.getToken(), null);
});

test('JSON-encodes non-multipart bodies and auto-injects application/json only when absent', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: '{"ok":true}', headers: [['content-type', 'application/json']] });
  });

  await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/json',
    method: 'POST',
    body: { a: 1 }
  });

  assert.equal(calls[0].init.body, JSON.stringify({ a: 1 }));
  assert.equal(getHeader(calls[0].init.headers, 'content-type'), 'application/json');

  await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/json',
    method: 'POST',
    body: { a: 1 },
    headers: { 'Content-Type': 'application/custom+json' }
  });

  assert.equal(getHeader(calls[1].init.headers, 'content-type'), 'application/custom+json');
});

test('rejects JSON encoding failures with INVALID_BODY', async () => {
  const loop = {};
  loop.self = loop;

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/bad-json',
      method: 'POST',
      body: loop
    }),
    (error) => {
      assert.equal(error.type, 'INVALID_BODY');
      return true;
    }
  );

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/bad-json',
      method: 'POST',
      body: undefined
    }),
    (error) => {
      assert.equal(error.type, 'INVALID_BODY');
      return true;
    }
  );
});

test('upload builds multipart when a top-level file reference is present and leaves multipart content-type to the runtime', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'uploaded' });
  });

  const uploadPath = await withTempFile(t, 'multipart path upload');
  const client = new CTGApiClient('https://api.example.com');

  await client.upload('/upload', {
    body: {
      file: uploadPath,
      purpose: 'avatar',
      nullable: null
    }
  });

  const init = calls[0].init;
  assert.equal(init.method, 'POST');
  assert.ok(init.body instanceof FormData);
  assert.equal(getHeader(init.headers, 'content-type'), null);
  assert.equal(init.body.get('purpose'), 'avatar');
  assert.equal(init.body.get('nullable'), 'null');
  assert.equal(init.body.get('file').name, 'upload.txt');
});

test('upload accepts explicit multipart wrapper metadata and method override', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'uploaded' });
  });

  const client = new CTGApiClient('https://api.example.com');
  await client.upload('/upload', {
    method: 'put',
    body: {
      file: {
        source: Buffer.from('abc'),
        filename: 'custom.bin',
        contentType: 'application/octet-stream'
      }
    }
  });

  const init = calls[0].init;
  assert.equal(init.method, 'PUT');
  assert.ok(init.body instanceof FormData);
  assert.equal(init.body.get('file').name, 'custom.bin');
  assert.equal(init.body.get('file').type, 'application/octet-stream');
});

test('rejects nested file references with INVALID_BODY and upload calls without a usable file with REQUEST_FAILED', async () => {
  const client = new CTGApiClient('https://api.example.com');

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/upload',
      method: 'POST',
      body: {
        nested: {
          file: Buffer.from('abc')
        }
      }
    }),
    (error) => {
      assert.equal(error.type, 'INVALID_BODY');
      return true;
    }
  );

  await assert.rejects(
    () => client.upload('/upload', {
      body: {
        note: 'no file here'
      }
    }),
    (error) => {
      assert.equal(error.type, 'REQUEST_FAILED');
      return true;
    }
  );
});

test('normalizes response status, ok flag, lowercase headers, duplicate headers, and set-cookie preservation', async (t) => {
  installFetchStub(t, async () => makeResponseWithSetCookie({
    status: 503,
    headers: [
      ['content-type', 'application/json'],
      ['x-one', 'a, b']
    ],
    setCookie: ['a=1; Path=/', 'b=2; Path=/'],
    body: '{"error":"down"}'
  }));

  const response = await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/health',
    method: 'GET'
  });

  assert.equal(response.status, 503);
  assert.equal(response.ok, false);
  assert.equal(response.headers['content-type'], 'application/json');
  assert.equal(response.headers['x-one'], 'a, b');
  assert.deepEqual(response.headers['set-cookie'], ['a=1; Path=/', 'b=2; Path=/']);
  assert.deepEqual(response.body, { error: 'down' });
});

test('returns raw text when response body is not valid JSON', async (t) => {
  installFetchStub(t, async () => makeResponse({
    status: 200,
    headers: [['content-type', 'text/plain']],
    body: 'plain text body'
  }));

  const response = await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/plain',
    method: 'GET'
  });

  assert.equal(response.body, 'plain text body');
});

test('maps fetch transport failures into DNS, SSL, connection, and request failure categories', async (t) => {
  const failures = [
    [{ cause: { code: 'ENOTFOUND' } }, 'DNS_FAILED'],
    [{ cause: { code: 'CERT_HAS_EXPIRED' } }, 'SSL_ERROR'],
    [{ cause: { code: 'ECONNREFUSED' } }, 'CONNECTION_FAILED'],
    [new Error('socket hang up'), 'REQUEST_FAILED']
  ];

  let index = 0;
  installFetchStub(t, async () => {
    const [error] = failures[index++];
    throw error;
  });

  for (const [, expectedType] of failures) {
    await assert.rejects(
      () => CTGApiClient.request({
        baseUrl: 'https://api.example.com',
        target: '/fail',
        method: 'GET'
      }),
      (error) => {
        assert.ok(error instanceof CTGError);
        assert.equal(error.type, expectedType);
        return true;
      }
    );
  }
});

test('distinguishes internal timeouts from caller-triggered aborts', async (t) => {
  installFetchStub(t, (url, init) => new Promise((resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  }));

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/slow',
      method: 'GET',
      timeout: 5
    }),
    (error) => {
      assert.equal(error.type, 'TIMEOUT');
      return true;
    }
  );

  const controller = new AbortController();
  const pending = CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/slow',
    method: 'GET',
    timeout: 1000,
    signal: controller.signal
  });
  controller.abort();

  await assert.rejects(pending, (error) => {
    assert.equal(error.type, 'REQUEST_FAILED');
    assert.equal(error.data.aborted, true);
    return true;
  });
});

test('enforces SSRF allowlists and deterministic URL construction before transport', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'ok' });
  });

  await CTGApiClient.request({
    baseUrl: 'https://api.example.com/v1/',
    target: 'users?id=1',
    method: 'GET',
    allowedSchemes: ['https'],
    allowedHosts: ['api.example.com']
  });

  assert.equal(String(calls[0].url), 'https://api.example.com/v1/users?id=1');

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: 'http://api.example.com/elsewhere',
      method: 'GET',
      allowedSchemes: ['https']
    }),
    (error) => {
      assert.equal(error.type, 'INVALID_URL');
      return true;
    }
  );

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: 'https://internal.example.net/private',
      method: 'GET',
      allowedHosts: ['api.example.com']
    }),
    (error) => {
      assert.equal(error.type, 'INVALID_URL');
      return true;
    }
  );
});

test('uses redirect manual and a default user-agent unless higher-priority headers override it', async (t) => {
  const calls = [];
  installFetchStub(t, async (url, init) => {
    calls.push({ url, init });
    return makeResponse({ body: 'ok' });
  });

  await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/defaults',
    method: 'GET'
  });

  assert.equal(calls[0].init.redirect, 'manual');
  assert.equal(getHeader(calls[0].init.headers, 'user-agent'), 'CTGAPIClient/1.0');

  await CTGApiClient.request({
    baseUrl: 'https://api.example.com',
    target: '/defaults',
    method: 'GET',
    userAgent: 'CustomAgent/5.0',
    headers: {
      'User-Agent': 'RequestAgent/9.0'
    }
  });

  assert.equal(getHeader(calls[1].init.headers, 'user-agent'), 'RequestAgent/9.0');
});

test('enforces maxResponseBytes before returning oversized bodies', async (t) => {
  installFetchStub(t, async () => makeResponse({
    status: 200,
    body: '0123456789abcdef'
  }));

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/large',
      method: 'GET',
      maxResponseBytes: 8
    }),
    (error) => {
      assert.equal(error.type, 'REQUEST_FAILED');
      return true;
    }
  );
});

test('streams response bodies when enforcing maxResponseBytes', async (t) => {
  let readCount = 0;
  let cancelCalled = false;
  const chunks = ['1234', '5678', '90ab'].map((value) => new TextEncoder().encode(value));

  installFetchStub(t, async () => ({
    status: 200,
    ok: true,
    headers: new Headers(),
    body: {
      getReader() {
        return {
          async read() {
            if (readCount >= chunks.length) {
              return { done: true, value: undefined };
            }

            const value = chunks[readCount];
            readCount += 1;
            return { done: false, value };
          },
          async cancel() {
            cancelCalled = true;
          },
          releaseLock() {}
        };
      }
    },
    text: async () => {
      throw new Error('readResponseBody should not use response.text() when streaming enforcement is available');
    }
  }));

  await assert.rejects(
    () => CTGApiClient.request({
      baseUrl: 'https://api.example.com',
      target: '/large-stream',
      method: 'GET',
      maxResponseBytes: 6
    }),
    (error) => {
      assert.equal(error.type, 'REQUEST_FAILED');
      assert.equal(readCount, 2);
      assert.equal(cancelCalled, true);
      return true;
    }
  );
});

test('supports convenience header mutators as chainable operations', () => {
  const client = new CTGApiClient('https://api.example.com');

  assert.equal(client.setHeader('x-one', '1'), client);
  assert.equal(client.setHeaders({ 'x-two': '2', 'x-three': '3' }), client);
  assert.equal(client.removeHeader('X-Two'), client);
});
