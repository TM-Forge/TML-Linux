// Owner: Time And Time Studio
// Date: 2026-12-26
//
// Same-origin proxy for Modrinth project icons. TMA's network allowlist only
// permits localhost, so the browser window loads icons through the launcher
// server instead of requesting cdn.modrinth.com directly.

import { SourceNotAllowedError, UpstreamError, ValidationError } from '../core/errors.js';
import { validateUrl } from '../security/urls.js';
import { assertOk, httpClient } from '../net/http.js';

const ICON_HOST = 'cdn.modrinth.com';
const MAX_ICON_BYTES = 2 * 1024 * 1024;
const IMAGE_TYPE_RE = /^image\/[a-z0-9.+-]+$/;

export function validateModrinthIconUrl(input) {
  if (typeof input !== 'string' || input.trim() === '') {
    throw new ValidationError('Modrinth icon URL is required', {
      code: 'INVALID_ICON_URL',
      details: { field: 'url' },
    });
  }
  const url = validateUrl(input.trim(), { source: 'modrinth' });
  if (url.hostname.toLowerCase() !== ICON_HOST || !url.pathname.startsWith('/data/')) {
    throw new SourceNotAllowedError('Modrinth icon URL must use cdn.modrinth.com/data/', {
      details: { host: url.hostname, source: 'modrinth' },
    });
  }
  return url;
}

export async function fetchModrinthIcon(input, { request = httpClient.request, checkOk = assertOk } = {}) {
  const url = validateModrinthIconUrl(input);
  const res = await request(url, {
    source: 'modrinth',
    method: 'GET',
    redirect: 'error',
    headers: { accept: 'image/avif,image/webp,image/png,image/*;q=0.8' },
    timeoutMs: 10000,
    maxBytes: MAX_ICON_BYTES,
  });
  checkOk(res);
  const contentType = String(res.headers?.['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPE_RE.test(contentType)) {
    throw new UpstreamError('Modrinth icon response is not an image', {
      details: { contentType: contentType || null },
    });
  }
  if (!Buffer.isBuffer(res.body) || res.body.length === 0) {
    throw new UpstreamError('Modrinth icon response is empty');
  }
  return { contentType, body: res.body };
}
