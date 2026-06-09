import test from 'node:test';
import assert from 'node:assert/strict';

import { CTGError, ERROR_CODES, ERROR_TYPES } from '../src/index.js';

test('exports bidirectional error code tables', () => {
  assert.equal(ERROR_TYPES.CONNECTION_FAILED, 1001);
  assert.equal(ERROR_TYPES.TIMEOUT, 1002);
  assert.equal(ERROR_TYPES.DNS_FAILED, 1003);
  assert.equal(ERROR_TYPES.SSL_ERROR, 1004);
  assert.equal(ERROR_TYPES.REQUEST_FAILED, 2001);
  assert.equal(ERROR_TYPES.INVALID_URL, 3001);
  assert.equal(ERROR_TYPES.INVALID_METHOD, 3002);
  assert.equal(ERROR_TYPES.INVALID_BODY, 3003);
  assert.equal(ERROR_TYPES.INVALID_HEADER, 3004);
  assert.equal(ERROR_TYPES.HTTP_ERROR, 4001);
  assert.equal(ERROR_CODES[4001], 'HTTP_ERROR');
});

test('constructs CTGError from symbolic name and numeric code', () => {
  const byType = new CTGError('INVALID_URL', 'bad target', { attemptedUrl: 'https://user:secret@example.com/path' });
  const byCode = new CTGError(3002, 'bad method');

  assert.equal(byType.name, 'CTGError');
  assert.equal(byType.type, 'INVALID_URL');
  assert.equal(byType.code, 3001);
  assert.equal(byType.message, 'bad target');
  assert.equal(byType.msg, 'bad target');
  assert.match(byType.data.attemptedUrl, /^https:\/\/\*\*\*@example\.com\/path$/);

  assert.equal(byCode.type, 'INVALID_METHOD');
  assert.equal(byCode.code, 3002);
});

test('rejects unknown symbolic names and numeric codes with native argument errors', () => {
  assert.throws(() => new CTGError('NOPE', 'x'), TypeError);
  assert.throws(() => new CTGError(9999, 'x'), TypeError);
});

test('redacts sensitive headers, bearer tokens, cookies, and URL credentials from data', () => {
  const error = new CTGError('REQUEST_FAILED', 'request failed', {
    headers: {
      Authorization: 'Bearer top-secret',
      Cookie: 'session=abc',
      'x-safe': 'value'
    },
    url: 'https://user:password@example.com/private',
    token: 'Bearer another-secret',
    nested: {
      authorization: 'Bearer hidden',
      cookie: 'id=1'
    }
  });

  assert.equal(error.data.headers.Authorization, '[REDACTED]');
  assert.equal(error.data.headers.Cookie, '[REDACTED]');
  assert.equal(error.data.headers['x-safe'], 'value');
  assert.match(error.data.url, /^https:\/\/\*\*\*@example\.com\/private$/);
  assert.equal(error.data.token, '[REDACTED]');
  assert.equal(error.data.nested.authorization, '[REDACTED]');
  assert.equal(error.data.nested.cookie, '[REDACTED]');
});

test('fires only the first matching on-handler and otherwise only when unmatched', () => {
  const matched = [];
  const unmatched = [];

  new CTGError('TIMEOUT', 'timed out')
    .on('REQUEST_FAILED', (error) => matched.push(`wrong:${error.type}`))
    .on('TIMEOUT', (error) => matched.push(`right:${error.type}`))
    .on('TIMEOUT', (error) => matched.push(`second:${error.type}`))
    .otherwise((error) => matched.push(`otherwise:${error.type}`));

  new CTGError('INVALID_BODY', 'bad body')
    .on('TIMEOUT', (error) => unmatched.push(`wrong:${error.type}`))
    .otherwise((error) => unmatched.push(`otherwise:${error.type}`));

  assert.deepEqual(matched, ['right:TIMEOUT']);
  assert.deepEqual(unmatched, ['otherwise:INVALID_BODY']);
});

test('supports the documented HTTP_ERROR escalation pattern', () => {
  const response = {
    status: 503,
    ok: false,
    headers: { 'content-type': 'application/json' },
    body: { error: 'service unavailable' }
  };

  const error = new CTGError('HTTP_ERROR', 'HTTP request failed', { response });

  assert.equal(error.type, 'HTTP_ERROR');
  assert.equal(error.code, 4001);
  assert.equal(error.data.response, response);
});
