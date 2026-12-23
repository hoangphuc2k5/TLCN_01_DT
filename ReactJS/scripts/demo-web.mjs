import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

if (process.env.NODE_ENV === 'production' || process.env.VERCEL) {
  throw new Error('The local demo web server must not run in production');
}
// A dedicated local entry point prevents accidentally using a deployed API.
process.env.API_PROXY_TARGET = 'http://127.0.0.1:8093';
process.env.VITE_BACKEND_URL = '';
const server = await createServer({
  root: fileURLToPath(new URL('..', import.meta.url)),
  server: { host: '127.0.0.1', port: 5175, strictPort: true },
});
await server.listen();
server.printUrls();
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close().then(() => process.exit(0)));
}
