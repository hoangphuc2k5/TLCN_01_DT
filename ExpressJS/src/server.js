require('dotenv').config();
const app = require('./app');
const http = require('node:http');
const { attachMessageGateway } = require('./config/realtime/realtime.config');
const logger = require("./config/logger/logger.config");
const ensureRuntimeStarted = require('./config/runtime/startup.config');
const mongoose = require('mongoose');
const { getAppName } = require("./utils/common/platform/app-name.util");
const port = process.env.PORT || 8080;
const appName = getAppName();

(async () => {
  try {
    await ensureRuntimeStarted();
    const server = http.createServer(app);
    // Keep slightly above typical 60s reverse-proxy idle timeouts to avoid intermittent 502s.
    server.keepAliveTimeout = Number(process.env.HTTP_KEEP_ALIVE_TIMEOUT_MS || 65000);
    server.headersTimeout = Number(process.env.HTTP_HEADERS_TIMEOUT_MS || 66000);
    const gateway = attachMessageGateway(server);
    server.listen(port, () => {
      logger.log(`${appName} API listening on port ${port}`);
    });

    let shuttingDown = false;
    const shutdown = async (signal) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.log(`Received ${signal}. Shutting down gracefully...`);
      gateway.close();
      server.close(async () => {
        try {
          await mongoose.disconnect();
          logger.log('Closed HTTP server and MongoDB connections.');
          process.exit(0);
        } catch (err) {
          logger.error('Error during disconnect:', err);
          process.exit(1);
        }
      });
      server.closeIdleConnections?.();
      setTimeout(() => {
        server.closeAllConnections?.();
        logger.error('Forcefully terminating process after shutdown timeout.');
        process.exit(1);
      }, 10000).unref();
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('unhandledRejection', (reason) => {
      logger.error('Unhandled promise rejection:', reason);
    });
    process.on('uncaughtException', (err) => {
      logger.error('Uncaught exception:', err);
      shutdown('uncaughtException');
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
})();
