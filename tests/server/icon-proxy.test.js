// Owner: Time And Time Studio
// Date: 2026-12-26

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../../src/core/config.js';
import { createLogger } from '../../src/core/logger.js';
import { createApiRouter } from '../../src/server/routes.js';

test('serves Modrinth icons from the same-origin proxy route', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tml-icon-proxy-'));
  try {
    const config = loadConfig({ env: { TML_DATA_DIR: dataDir, TML_PORT: '0', TML_LOG_LEVEL: 'silent' } });
    const logger = createLogger({ level: 'silent' });
    let requested = null;
    const router = createApiRouter({
      config,
      logger,
      modrinth: {},
      modrinthIcon: async (url) => {
        requested = url;
        return { contentType: 'image/png', body: Buffer.from('PNGDATA') };
      },
    });
    const headers = {};
    let sent = null;
    let statusCode = 0;
    const res = {
      statusCode: 0,
      setHeader(key, value) { headers[key.toLowerCase()] = value; },
      end(body) { statusCode = this.statusCode; sent = body; },
    };
    const matched = router.match('GET', '/api/modrinth/icon');
    assert.ok(matched && !matched.allowed);
    const result = await matched.handler({
      params: matched.params,
      query: new URLSearchParams({ url: 'https://cdn.modrinth.com/data/P1/icon.png' }),
      res,
    });
    assert.equal(result, undefined);
    assert.equal(requested, 'https://cdn.modrinth.com/data/P1/icon.png');
    assert.equal(statusCode, 200);
    assert.equal(headers['content-type'], 'image/png');
    assert.equal(headers['cache-control'], 'public, max-age=86400');
    assert.equal(sent.toString('utf8'), 'PNGDATA');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
