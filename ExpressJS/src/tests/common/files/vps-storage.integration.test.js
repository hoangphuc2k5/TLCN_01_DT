const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { createApp } = require('../../../../storage-server/server');
const Storage = require('../../../services/common/files/file-storage.service');

test('VPS driver uploads, streams and deletes private files through signed requests', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'edu-vps-'));
  const secret = randomBytes(32).toString('hex');
  const server = createApp({ root, secret, maxBytes: 32 }).listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await fs.rm(root, { recursive: true, force: true });
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const fetchHttp = global.fetch;
  const oldUrl = process.env.FILE_VPS_URL;
  const oldSecret = process.env.FILE_VPS_SIGNING_SECRET;
  t.after(() => {
    if (oldUrl === undefined) delete process.env.FILE_VPS_URL;
    else process.env.FILE_VPS_URL = oldUrl;
    if (oldSecret === undefined) delete process.env.FILE_VPS_SIGNING_SECRET;
    else process.env.FILE_VPS_SIGNING_SECRET = oldSecret;
  });
  process.env.FILE_VPS_URL = 'https://storage.example.invalid';
  const storage = new Storage();
  delete process.env.FILE_VPS_SIGNING_SECRET;
  assert.throws(() => storage.adapter('vps'), /Invalid VPS storage configuration/);
  process.env.FILE_VPS_SIGNING_SECRET = secret;
  let replay;
  t.mock.method(global, 'fetch', (url, options) => {
    replay = options?.headers.Authorization;
    return fetchHttp(new URL(new URL(url).pathname, origin), options);
  });
  const key = 'a'.repeat(24) + '/a8088d1d-eaf9-47da-bc2e-bbb92235a513';
  const url = origin + '/api/files/' + encodeURIComponent(key);
  const signedGet = (pathname, id = '') => fetchHttp(origin + pathname, {
    headers: { Authorization: `Bearer ${jwt.sign({ method: 'GET', pathname, id }, secret, {
      algorithm: 'HS256', audience: 'edumoet-storage', issuer: 'edumoet-api', expiresIn: 60,
    })}` },
  });
  const adapter = storage.adapter('vps');
  const asset = { key, buffer: Buffer.from('private document') };
  assert.deepEqual(await (await fetchHttp(origin + '/api/health')).json(), { status: 'ok' });
  const stats = await signedGet('/api/storage/stats');
  assert.equal(stats.status, 200);
  assert.ok((await stats.json()).capacityBytes > 0);
  assert.equal((await fetchHttp(url)).status, 401);
  await adapter.put(asset);
  await assert.rejects(adapter.put(asset), { statusCode: 409 });
  await assert.rejects(adapter.put({ ...asset, buffer: Buffer.alloc(33) }), { statusCode: 413 });
  const chunks = [];
  for await (const chunk of await adapter.read(asset)) chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), asset.buffer);
  const download = await signedGet(`/api/files/${encodeURIComponent(key)}/download`, key);
  assert.match(download.headers.get('content-disposition'), /^attachment/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), asset.buffer);
  assert.equal((await fetchHttp(url, { method: 'DELETE', headers: { Authorization: replay } })).status, 403);
  await adapter.remove(asset);
  await adapter.remove(asset);
  await assert.rejects(adapter.read(asset), { statusCode: 404 });
});
