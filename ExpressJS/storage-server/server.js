const express = require('express');
const jwt = require('jsonwebtoken');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const keyPattern = /^[a-f0-9]{24}\/(?:[a-z0-9_-]+\/)?[a-f0-9-]{36}(?:\.(?:txt|pdf|png|jpe?g|docx|xlsx|pptx))?$/;

function createApp({ root, secret, maxBytes = 10 * 1024 ** 2 }) {
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Storage signing secret must be at least 32 bytes');
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 64 * 1024 ** 2) throw new Error('Invalid storage size limit');
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });

  function authorize(req, res, next) {
    const id = req.params.id ?? req.get('X-Storage-Id') ?? '';
    if (req.path !== '/api/storage/stats' && !keyPattern.test(id)) return res.sendStatus(400);
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
    try {
      const claims = jwt.verify(token, secret, {
        algorithms: ['HS256'], audience: 'edumoet-storage', issuer: 'edumoet-api', maxAge: '60s',
      });
      if (claims.method !== req.method || claims.pathname !== req.path || claims.id !== id) return res.sendStatus(403);
    } catch {
      return res.sendStatus(401);
    }
    req.storagePath = path.join(root, id);
    next();
  }

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.post('/api/files/upload', authorize, express.raw({ type: 'application/octet-stream', limit: maxBytes, inflate: false }), async (req, res, next) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) return res.sendStatus(400);
    const temporary = `${req.storagePath}.${randomUUID()}.tmp`;
    try {
      await fs.mkdir(path.dirname(req.storagePath), { recursive: true, mode: 0o700 });
      await fs.writeFile(temporary, req.body, { flag: 'wx', mode: 0o600 });
      await fs.link(temporary, req.storagePath);
      res.status(201).end();
    } catch (error) {
      next(error);
    } finally {
      await fs.rm(temporary, { force: true }).catch(error => console.error('Storage temporary cleanup failed', error.code));
    }
  });

  app.get(['/api/files/:id', '/api/files/:id/download'], authorize, async (req, res, next) => {
    try {
      const file = await fs.open(req.storagePath, 'r');
      res.type('application/octet-stream');
      if (req.path.endsWith('/download')) res.attachment('download');
      await pipeline(file.createReadStream(), res);
    } catch (error) {
      next(error);
    }
  });
  app.delete('/api/files/:id', authorize, async (req, res, next) => {
    try {
      await fs.rm(req.storagePath, { force: true });
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });
  app.get('/api/storage/stats', authorize, async (_req, res, next) => {
    try {
      const { bsize, blocks, bavail } = await fs.statfs(root);
      res.json({ capacityBytes: blocks * bsize, availableBytes: bavail * bsize });
    } catch (error) {
      next(error);
    }
  });
  app.use((error, _req, res, next) => {
    if (res.headersSent || res.destroyed) return next(error);
    const status = error.code === 'ENOENT' ? 404 : error.code === 'EEXIST' ? 409 : error.status || 500;
    if (status >= 500) console.error('Storage request failed', error.code || error.name);
    res.sendStatus(status);
  });
  return app;
}

if (require.main === module) {
  createApp({
    root: process.env.STORAGE_ROOT || '/opt/file-storage/uploads',
    secret: process.env.FILE_VPS_SIGNING_SECRET,
    maxBytes: Number(process.env.FILE_MAX_BYTES || 10 * 1024 ** 2),
  }).listen(3001, '0.0.0.0');
}

module.exports = { createApp };
