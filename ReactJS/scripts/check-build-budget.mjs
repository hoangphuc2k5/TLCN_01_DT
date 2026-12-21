import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const dist = path.resolve(fileURLToPath(new URL('../dist/', import.meta.url)));
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const tags = html.match(/<(?:script|link)\b[^>]*>/g) || [];
const attribute = (tag, name) => tag.match(new RegExp(`\\b${name}=["']([^"']+)["']`))?.[1];
const entry = tags.find(tag => tag.startsWith('<script') && attribute(tag, 'type') === 'module');
const entryUrl = entry && attribute(entry, 'src');
if (!entryUrl?.startsWith('/assets/')) throw new Error('Cannot identify the local module entry in dist/index.html');
const urls = [...new Set([entryUrl, ...tags.filter(tag => attribute(tag, 'rel') === 'modulepreload').map(tag => attribute(tag, 'href'))])];
const files = urls.map(url => {
  const filename = path.resolve(dist, `.${url}`);
  if (!filename.startsWith(`${dist}${path.sep}`)) throw new Error('Build asset is outside dist');
  const bytes = fs.readFileSync(filename);
  return { file: url, bytes: bytes.length, gzipBytes: gzipSync(bytes).length };
});
const metrics = {
  entry: files[0],
  entryLimitBytes: 100000,
  // Keep bootstrap preloads bounded as well as the application's entry.
  bootstrapLimitBytes: 600000,
  bootstrapBytes: files.reduce((sum, file) => sum + file.bytes, 0),
  bootstrapGzipBytes: files.reduce((sum, file) => sum + file.gzipBytes, 0),
  files,
};
fs.writeFileSync(path.join(dist, 'build-metrics.json'), `${JSON.stringify(metrics, null, 2)}\n`);
console.log(`Entry: ${metrics.entry.bytes} / ${metrics.entryLimitBytes} bytes; entry + modulepreloads: ${metrics.bootstrapBytes} / ${metrics.bootstrapLimitBytes} bytes`);
if (metrics.entry.bytes > metrics.entryLimitBytes || metrics.bootstrapBytes > metrics.bootstrapLimitBytes) {
  console.error('Frontend JavaScript budget exceeded');
  process.exitCode = 1;
}
