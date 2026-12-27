const { test } = require('node:test');
const assert = require('node:assert/strict');
const { resolve, join } = require('node:path');
const { assetPath, headersFor } = require('./protocol.cjs');

const root = resolve('五更镇魂录', '资源', 'dist');
test('local origin and assets work from a path with Unicode, queries and spaces', () => {
  assert.equal(assetPath(root, 'wugeng://game/'), join(root, 'index.html'));
  assert.equal(assetPath(root, 'wugeng://game/assets/纸人%20A.webp?ver=1#glow'), join(root, 'assets', '纸人 A.webp'));
});
test('foreign origins, encoded path escapes and broken requests cannot read other files', () => {
  for (const href of [
    'https://game/index.html', 'file:///dist/game/index.html', 'wugeng://game@elsewhere/index.html',
    'wugeng://game/..%2Fsecret', 'wugeng://game/assets%2F..%2F..%2Fsecret', 'wugeng://game/..%5Csecret',
    'wugeng://game/%2Fetc/passwd', 'wugeng://game/C%3A%5Cgame', 'wugeng://game/%00.css', 'wugeng://game/%E5',
  ]) assert.equal(assetPath(root, href), null, href);
});
test('preserve range and MIME headers while applying the local content policy to HTML', () => {
  const headers = headersFor('index.html', { 'Content-Type': 'text/html' });
  assert.equal(headers.get('content-type'), 'text/html');
  assert.match(headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(headers.get('cache-control'), 'no-store');
  const audio = headersFor('bell.ogg', { 'Content-Range': 'bytes 10-20/1000' });
  assert.equal(audio.get('content-range'), 'bytes 10-20/1000');
});
