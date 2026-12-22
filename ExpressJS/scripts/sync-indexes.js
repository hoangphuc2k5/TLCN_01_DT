require('dotenv').config();
const database = require('../src/config/database/database.config');

const LEGACY_NON_PARTIAL_INDEXES = [
  { collection: 'users', replacements: { googleId_1: 'googleId_partial', ssoSubject_1: 'ssoSubject_partial' } },
  { collection: 'notifications', replacements: { emailState_1_createdAt_1: 'emailState_pending_createdAt' } },
];

async function dropLegacyNonPartial(db, targets = LEGACY_NON_PARTIAL_INDEXES, log = console.log) {
  const dropped = [];
  for (const { collection, replacements } of targets) {
    let indexes = [];
    try {
      indexes = await db.collection(collection).indexes();
    } catch (err) {
      if (err?.code === 26 || err?.codeName === 'NamespaceNotFound') continue;
      throw err;
    }
    const byName = new Map(indexes.map(idx => [idx.name, idx]));
    for (const [name, replacement] of Object.entries(replacements)) {
      const existing = byName.get(name);
      if (!existing || existing.partialFilterExpression || !byName.get(replacement)?.partialFilterExpression) continue;
      try {
        await db.collection(collection).dropIndex(name);
        dropped.push(`${collection}.${name}`);
        log(`Dropped legacy non-partial index: ${collection}.${name}`);
      } catch (err) {
        if (err?.code === 27 || err?.codeName === 'IndexNotFound') continue;
        throw err;
      }
    }
  }
  return dropped;
}

async function syncAllIndexes({ db, models, prune = false, log = console.log }) {
  const synced = [];
  for (const [key, model] of Object.entries(models)) {
    if (typeof model?.createIndexes !== 'function') continue;
    await model.createIndexes();
    synced.push(key);
  }
  const dropped = await dropLegacyNonPartial(db, LEGACY_NON_PARTIAL_INDEXES, log);
  if (prune) {
    for (const model of Object.values(models)) {
      if (typeof model?.syncIndexes === 'function') await model.syncIndexes();
    }
  }
  log(`Synced indexes for ${synced.length} models (prune=${prune}, dropped=${dropped.length}).`);
  return { dropped, synced };
}

async function main() {
  const prune = process.argv.includes('--prune');
  const connect = database.createConnection({
    env: { ...process.env, MONGO_AUTO_INDEX: 'false' },
  });
  let conn;
  try {
    conn = await connect();
    const { models } = require('../src/config/container');
    await syncAllIndexes({ db: conn.db, models, prune });
  } finally {
    if (conn) await database.disconnect();
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error('sync-indexes failed:', err?.message || err);
    process.exitCode = 1;
  });
}

module.exports = { LEGACY_NON_PARTIAL_INDEXES, dropLegacyNonPartial, syncAllIndexes };
