const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

test('documented seed CLI creates usable demo accounts through the application container', { timeout: 60000 }, async () => {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  try {
    const uri = mongo.getUri();
    const { stdout } = await promisify(execFile)(process.execPath, ['src/config/seed/seed.config.js'], {
      cwd: path.resolve(__dirname, '../../../..'),
      timeout: 45000,
      windowsHide: true,
      env: { ...process.env, NODE_ENV: 'test', MONGO_DB_URL: uri, DEFAULT_PASSWORD: 'unique-test-seed-password' },
    });
    assert.match(stdout, /SEED COMPLETE/);
    assert.ok(!stdout.includes('unique-test-seed-password'));
    await mongoose.connect(uri);
    const db = mongoose.connection.db;
    assert.equal(await db.collection('schools').countDocuments(), 2);
    assert.equal(await db.collection('roles').countDocuments({ isSystem: true }), 10);
    const student = await db.collection('users').findOne({ email: 'hs1@as1.edu.vn' });
    assert.equal(student.role, 'STUDENT');
    assert.equal(await bcrypt.compare('unique-test-seed-password', student.password), true);
    assert.ok(student.classId);
    const parent = await db.collection('users').findOne({ email: 'phuhuynh@as1.edu.vn' });
    assert.ok(parent.parentOf.some(id => id.equals(student._id)));
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
});
