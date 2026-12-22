require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

const apiRoutes = require("./routes/common/shared/api.routes");
const authenticate = require("./middleware/common/security/auth.middleware");
const tenantContext = require("./middleware/common/security/tenant.middleware");
const { notFoundHandler, errorHandler } = require("./middleware/common/http/error-handler.middleware");
const gzipMiddleware = require("./middleware/common/http/compression.middleware");
const logger = require("./config/logger/logger.config");

const { getAppName } = require("./utils/common/platform/app-name.util");
const crypto = require('node:crypto');

const app = express();

// Trust explicit reverse-proxy hop count or boolean so req.ip reflects the client IP safely.
const trustProxyRaw = process.env.TRUST_PROXY;
if (trustProxyRaw !== undefined && trustProxyRaw !== '') {
  const lowered = String(trustProxyRaw).trim().toLowerCase();
  if (lowered === 'true') app.set('trust proxy', true);
  else if (lowered === 'false') app.set('trust proxy', false);
  else {
    const hops = Number(lowered);
    app.set('trust proxy', Number.isInteger(hops) && hops >= 0 ? hops : trustProxyRaw);
  }
} else if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

const appName = getAppName();
const allowedOrigins = new Set(
  [process.env.FRONTEND_URL, process.env.CORS_ALLOWED_ORIGINS]
    .filter(Boolean)
    .flatMap(value => value.split(','))
    .map(value => value.trim().replace(/\/$/, ''))
    .filter(Boolean)
);

app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.has(origin));
    },
    credentials: true,
    exposedHeaders: ['Content-Disposition', 'Content-Length'],
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(gzipMiddleware({ threshold: 1024, level: 5 }));

if (process.env.NODE_ENV === 'production') {
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
      if (res.statusCode >= 500 || process.env.ACCESS_LOG_ENABLED === 'true') {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        logger.log(JSON.stringify({
          type: 'http',
          reqId: req.id,
          method: req.method,
          path: req.originalUrl.split('?')[0],
          status: res.statusCode,
          ms: Number(ms.toFixed(1)),
          ip: req.ip,
        }));
      }
    });
    next();
  });
} else if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

app.get('/', (req, res) => {
  res.json({
    EC: 0,
    EM: `${appName} API`,
    data: { version: '1.0.0', docs: '/v1/api/health', appName },
  });
});

// Health probe stays ahead of auth/tenant middleware so probes never incur middleware overhead.
app.get('/v1/api/health', (req, res) => {
  const mongoose = require('mongoose');
  const isDbConnected = mongoose.connection.readyState === 1;
  res.set('Cache-Control', 'no-store');
  res.status(isDbConnected ? 200 : 503).json({
    EC: isDbConnected ? 0 : 503,
    EM: isDbConnected ? 'OK' : 'Database disconnected',
    data: {
      status: isDbConnected ? 'up' : 'down',
      database: isDbConnected ? 'connected' : 'disconnected',
      uptime: process.uptime(),
    },
  });
});

// Prevent browsers/shared proxies from heuristically caching authenticated tenant responses by default.
app.use('/v1/api', (req, res, next) => {
  if (!res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'private, no-store');
  }
  next();
}, authenticate, tenantContext, apiRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
