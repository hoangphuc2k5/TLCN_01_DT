import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGoogleIdentity } from '../../src/services/google-identity.js';

function createEnvironment() {
  const windowObject = {};
  const scripts = [];
  const documentObject = {
    createElement() {
      const script = new EventTarget();
      script.remove = () => { script.removed = true; };
      return script;
    },
    head: { appendChild(script) { scripts.push(script); } },
  };
  return { windowObject, documentObject, scripts };
}

test('uses an already loaded Google identity without adding a script', async () => {
  const env = createEnvironment();
  const identity = {};
  env.windowObject.google = { accounts: { id: identity } };
  assert.equal(await loadGoogleIdentity(env), identity);
  assert.equal(env.scripts.length, 0);
});

test('shares one request and resolves after Google loads', async () => {
  const env = createEnvironment();
  const first = loadGoogleIdentity(env);
  const second = loadGoogleIdentity(env);
  assert.equal(first, second);
  assert.equal(env.scripts.length, 1);
  assert.equal(env.scripts[0].src, 'https://accounts.google.com/gsi/client');
  const identity = {};
  env.windowObject.google = { accounts: { id: identity } };
  env.scripts[0].dispatchEvent(new Event('load'));
  assert.equal(await first, identity);
});

test('removes a failed script and permits retry', async () => {
  const env = createEnvironment();
  const first = loadGoogleIdentity(env);
  env.scripts[0].dispatchEvent(new Event('error'));
  await assert.rejects(first, /Không tải được/);
  assert.equal(env.scripts[0].removed, true);
  const second = loadGoogleIdentity(env);
  env.windowObject.google = { accounts: { id: {} } };
  env.scripts[1].dispatchEvent(new Event('load'));
  await second;
});

test('rejects when the script has no identity or times out', async () => {
  const env = createEnvironment();
  const missing = loadGoogleIdentity(env);
  env.scripts[0].dispatchEvent(new Event('load'));
  await assert.rejects(missing, /Không tải được/);
  await assert.rejects(loadGoogleIdentity({ ...env, timeoutMs: 5 }), /Không tải được/);
  assert.equal(env.scripts[1].removed, true);
});
