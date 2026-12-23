const jwt = require('jsonwebtoken');
const { Readable } = require('node:stream');

const audience = 'edumoet-storage';
const issuer = 'edumoet-api';

function createAdapter() {
  const origin = new URL(process.env.FILE_VPS_URL);
  const secret = process.env.FILE_VPS_SIGNING_SECRET;
  if (origin.protocol !== 'https:' || !secret || Buffer.byteLength(secret) < 32) {
    throw new Error('Invalid VPS storage configuration');
  }

  async function request(method, pathname, id, buffer) {
    const token = jwt.sign({ method, pathname, id }, secret, {
      algorithm: 'HS256', audience, issuer, expiresIn: 60,
    });
    const result = await fetch(new URL(pathname, origin), {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(buffer && {
        'Content-Type': 'application/octet-stream', 'X-Storage-Id': id,
      }) },
      body: buffer,
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
    if (!result.ok) {
      await result.body?.cancel();
      throw Object.assign(new Error(`VPS storage returned ${result.status}`), { statusCode: result.status });
    }
    return result;
  }

  return {
    put: async asset => { await request('POST', '/api/files/upload', asset.key, asset.buffer); },
    read: async asset => Readable.fromWeb((await request('GET', `/api/files/${encodeURIComponent(asset.key)}`, asset.key)).body),
    remove: async asset => { await request('DELETE', `/api/files/${encodeURIComponent(asset.key)}`, asset.key); },
  };
}

module.exports = { createAdapter };
