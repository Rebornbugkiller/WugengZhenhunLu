const path = require('node:path');

function assetPath(root, href) {
  try {
    const url = new URL(href);
    if (url.protocol !== 'wugeng:' || url.host !== 'game' || url.username || url.password) return null;
    const key = decodeURIComponent(url.pathname).slice(1) || 'index.html';
    if (/[\\:\x00]/.test(key) || key.split('/').some(s => !s || s === '.' || s === '..')) return null;
    const file = path.resolve(root, key);
    return file.startsWith(root + path.sep) ? file : null;
  } catch {
    return null;
  }
}

function headersFor(file, sourceHeaders) {
  const headers = new Headers(sourceHeaders);
  // Local paths stay stable between upgrades, including un-hashed /public art.
  headers.set('cache-control', 'no-store');
  if (path.extname(file) === '.html') {
    // Pixi compiles WebGL upload functions dynamically in the sandboxed renderer.
    headers.set('content-security-policy', [
      "default-src 'self'",
      "script-src 'self' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "media-src 'self' data: blob:",
      "connect-src 'self' blob: data:",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "base-uri 'none'",
    ].join('; '));
  }
  return headers;
}

module.exports = { assetPath, headersFor };
