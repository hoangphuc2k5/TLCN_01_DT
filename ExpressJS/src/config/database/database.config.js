require('dotenv').config();
const mongoose = require('mongoose');
const dns = require('node:dns');

// Optional process-local override for networks that refuse Atlas SRV/TXT queries.
// Configure before opening connections; never change the machine's DNS settings.
const dnsServers = (process.env.DNS_SERVERS || '').split(',').map(value => value.trim()).filter(Boolean);
if (dnsServers.length) dns.setServers(dnsServers);

const parsePoolNumber = (value, fallback) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : fallback;
};

function createConnection({
  mongoose: client = mongoose,
  env = process.env,
  assertUsable = db => require('../../repository/admin/backup.repository').assertUsable(db),
  logger = require('../logger/logger.config'),
} = {}) {
  let inFlight;

  return function connection() {
    if (inFlight) return inFlight;
    // Set the shared promise before any driver or guard work can begin.
    inFlight = Promise.resolve().then(async () => {
      const uri = env.MONGO_DB_URL;
      if (!uri) throw new Error('MONGO_DB_URL is missing');

      if (client.connection.readyState === 1) {
        await assertUsable(client.connection.db);
        logger.log('Reusing existing MongoDB connection (Singleton)');
        return client.connection;
      }

      const defaultPool = env.VERCEL ? 5 : 25;
      const serverSelectionTimeoutMS = parsePoolNumber(env.MONGO_SERVER_SELECTION_TIMEOUT_MS, 5000);
      const connectTimeoutMS = parsePoolNumber(env.MONGO_CONNECT_TIMEOUT_MS, 5000);
      const socketTimeoutMS = parsePoolNumber(env.MONGO_SOCKET_TIMEOUT_MS, 30000);
      const maxPoolSize = parsePoolNumber(env.MONGO_MAX_POOL_SIZE, defaultPool);
      const minPoolSize = env.VERCEL ? 0 : Math.min(parsePoolNumber(env.MONGO_MIN_POOL_SIZE, 2), maxPoolSize);
      const maxIdleTimeMS = parsePoolNumber(env.MONGO_MAX_IDLE_TIME_MS, 60000);
      const autoIndex = env.MONGO_AUTO_INDEX !== undefined
        ? env.MONGO_AUTO_INDEX === 'true'
        : env.NODE_ENV !== 'production';

      // Probe before connecting Mongoose: model auto-create/index work must not
      // touch a partially restored target before its guard has been checked.
      const probe = new client.mongo.MongoClient(uri, {
        maxPoolSize: 1,
        serverSelectionTimeoutMS,
        connectTimeoutMS,
        socketTimeoutMS,
      });
      try {
        await probe.connect();
        await assertUsable(probe.db());
      } finally { await probe.close(); }
      await client.connect(uri, {
        maxPoolSize,
        minPoolSize,
        serverSelectionTimeoutMS,
        connectTimeoutMS,
        socketTimeoutMS,
        maxIdleTimeMS,
        autoIndex,
      });
      logger.log('Connected to MongoDB');
      return client.connection;
    }).finally(() => { inFlight = undefined; });
    return inFlight;
  };
}

module.exports = createConnection();
module.exports.createConnection = createConnection;
module.exports.disconnect = () => mongoose.disconnect();
