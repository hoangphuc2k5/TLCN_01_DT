const zlib = require('node:zlib');

const COMPRESSIBLE_RE = /^(?:application\/(?:json|javascript|xml)|text\/(?!event-stream))/i;
const DEFAULT_THRESHOLD = 1024;

const acceptsGzip = (header) => {
  if (!header) return false;
  const parts = String(header).toLowerCase().split(',');
  for (const part of parts) {
    const [encoding, ...params] = part.trim().split(';');
    if (encoding.trim() !== 'gzip') continue;
    const qParam = params.find((p) => p.trim().startsWith('q='));
    if (!qParam) return true;
    const q = Number(qParam.split('=')[1]);
    return Number.isFinite(q) && q > 0;
  }
  return false;
};

/**
 * Zero-dependency gzip compression for buffered Express responses (res.json / res.send).
 * Leaves streaming downloads (pipeline) and SSE streams (res.write) untouched.
 */
const gzipMiddleware = ({ threshold = DEFAULT_THRESHOLD, level = 6 } = {}) => (req, res, next) => {
  if (req.method === 'HEAD') return next();
  if (!acceptsGzip(req.headers['accept-encoding'])) return next();

  const originalSend = res.send.bind(res);
  res.send = (body) => {
    if (
      body === undefined ||
      body === null ||
      res.headersSent ||
      res.writableEnded ||
      res.destroyed ||
      res.getHeader('Content-Encoding') ||
      res.statusCode === 204 ||
      res.statusCode === 304
    ) {
      return originalSend(body);
    }

    const contentType = String(res.getHeader('Content-Type') || '');
    // Skip untyped strings/buffers so Express preserves its default Content-Type handling.
    if (!contentType || !COMPRESSIBLE_RE.test(contentType)) {
      return originalSend(body);
    }

    let buffer;
    if (Buffer.isBuffer(body)) {
      buffer = body;
    } else if (typeof body === 'string') {
      buffer = Buffer.from(body, 'utf8');
    } else {
      return originalSend(body);
    }

    if (buffer.length < threshold) {
      return originalSend(body);
    }

    res.vary('Accept-Encoding');
    zlib.gzip(buffer, { level }, (err, compressed) => {
      if (res.headersSent || res.writableEnded || res.destroyed) return;
      if (err || compressed.length >= buffer.length) {
        originalSend(buffer);
        return;
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', compressed.length);
      originalSend(compressed);
    });
    return res;
  };

  next();
};

module.exports = gzipMiddleware;
