const { test } = require('node:test');
const assert = require('node:assert/strict');
const { gunzipSync } = require('node:zlib');
const gzip = require('../../../middleware/common/http/compression.middleware');

function response(contentType = 'application/json') {
  const headers = new Map([['Content-Type', contentType]]);
  let deliver;
  const sent = new Promise(resolve => { deliver = resolve; });
  const res = {
    statusCode: 200,
    getHeader: name => headers.get(name),
    setHeader: (name, value) => headers.set(name, value),
    vary: name => headers.set('Vary', name),
    send: deliver,
  };
  return { res, sent, headers };
}

function attach(res, encoding, options) {
  gzip(options)({ method: 'GET', headers: { 'accept-encoding': encoding } }, res, () => {});
}

test('gzip honors weighted negotiation and leaves an identity response unchanged', async () => {
  const body = JSON.stringify({ text: 'EduMoet '.repeat(200) });
  for (const encoding of ['br', 'br, gzip;q=0']) {
    const { res, sent, headers } = response();
    attach(res, encoding);
    res.send(body);
    assert.equal(await sent, body);
    assert.equal(headers.has('Content-Encoding'), false);
  }
  const { res, sent, headers } = response();
  attach(res, 'br, gzip;q=0.8');
  res.send(body);
  assert.equal(gunzipSync(await sent).toString(), body);
  assert.equal(headers.get('Content-Encoding'), 'gzip');
  assert.equal(headers.get('Vary'), 'Accept-Encoding');
});

test('gzip preserves untyped content and lets Express handle object bodies', async () => {
  for (const [contentType, body] of [['', Buffer.alloc(2048)], ['application/json', { message: 'ok' }]]) {
    const { res, sent, headers } = response(contentType);
    attach(res, 'gzip');
    res.send(body);
    assert.equal(await sent, body);
    assert.equal(headers.has('Content-Encoding'), false);
  }
});

test('gzip returns the original buffer when compression makes it larger', async () => {
  const body = Buffer.from('tiny');
  const { res, sent, headers } = response('text/plain');
  attach(res, 'gzip', { threshold: 1 });
  res.send(body);
  assert.equal(await sent, body);
  assert.equal(headers.has('Content-Encoding'), false);
  assert.equal(headers.get('Vary'), 'Accept-Encoding');
});

test('gzip leaves pre-encoded and below-threshold responses alone', async () => {
  const encoded = response();
  encoded.res.setHeader('Content-Encoding', 'br');
  const buffer = Buffer.alloc(2048);
  attach(encoded.res, 'gzip');
  encoded.res.send(buffer);
  assert.equal(await encoded.sent, buffer);
  assert.equal(encoded.headers.get('Content-Encoding'), 'br');

  const small = response();
  attach(small.res, 'gzip');
  small.res.send('{"ok":true}');
  assert.equal(await small.sent, '{"ok":true}');
  assert.equal(small.headers.has('Vary'), false);
});
