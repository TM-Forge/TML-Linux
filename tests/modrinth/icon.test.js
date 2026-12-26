// Owner: Time And Time Studio
// Date: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchModrinthIcon, validateModrinthIconUrl } from '../../src/modrinth/icon.js';

test('validates Modrinth CDN icon URLs only', () => {
  const url = validateModrinthIconUrl('https://cdn.modrinth.com/data/AANobbMI/295862f4.webp');
  assert.equal(url.hostname, 'cdn.modrinth.com');
  for (const bad of [
    '',
    'http://cdn.modrinth.com/data/P1/icon.png',
    'https://api.modrinth.com/v2/project/P1',
    'https://cdn.modrinth.com/assets/logo.png',
    'https://cdn.modrinth.com.evil.example/data/P1/icon.png',
    'https://cdn.modrinth.com:8443/data/P1/icon.png',
    'https://user:pass@cdn.modrinth.com/data/P1/icon.png',
    'https://evil.example/data/P1/icon.png',
  ]) {
    assert.throws(() => validateModrinthIconUrl(bad), `${bad || '(empty)'} must be rejected`);
  }
});

test('fetches icon bytes through the validated proxy', async () => {
  const body = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  let seen;
  const result = await fetchModrinthIcon('https://cdn.modrinth.com/data/P1/icon.png', {
    request: async (url, options) => {
      seen = { href: url.href, options };
      return { status: 200, headers: { 'content-type': 'image/png; charset=binary' }, body };
    },
    checkOk: (res) => assert.equal(res.status, 200),
  });
  assert.equal(seen.href, 'https://cdn.modrinth.com/data/P1/icon.png');
  assert.equal(seen.options.source, 'modrinth');
  assert.equal(seen.options.redirect, 'error');
  assert.equal(seen.options.maxBytes, 2 * 1024 * 1024);
  assert.equal(result.contentType, 'image/png');
  assert.deepEqual(result.body, body);
});

test('rejects non-image, empty and upstream-error icon responses', async () => {
  const validate = (url) => validateModrinthIconUrl(url);
  const base = {
    url: 'https://cdn.modrinth.com/data/P1/icon.png',
    validate,
  };
  await assert.rejects(
    fetchModrinthIcon(base.url, {
      request: async () => ({ status: 200, headers: { 'content-type': 'text/html' }, body: Buffer.from('<html>') }),
      checkOk: () => {},
    }),
    /not an image/,
  );
  await assert.rejects(
    fetchModrinthIcon(base.url, {
      request: async () => ({ status: 200, headers: { 'content-type': 'image/png' }, body: Buffer.alloc(0) }),
      checkOk: () => {},
    }),
    /empty/,
  );
  await assert.rejects(
    fetchModrinthIcon(base.url, {
      request: async () => ({ status: 404, headers: {}, body: Buffer.alloc(0) }),
      checkOk: () => { throw new Error('HTTP 404'); },
    }),
    /HTTP 404/,
  );
});
