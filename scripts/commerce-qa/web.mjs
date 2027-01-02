// Runs the Commerce web for the launcher, in its own process: the backend needs NODE_ENV=production, which makes
// Vite serve the public demo. See startWeb in qa.mjs, which also decides the environment of this process.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from '../mission-env/guard.mjs';

const WEB = join(ROOT, 'src/frontend/trevvos-commerce');

// The launcher decides when to stop, also after Ctrl+C. Without the launcher, nothing keeps running.
process.on('SIGINT', () => {});
process.once('disconnect', () => process.exit(0));

const { createServer } = await import(pathToFileURL(createRequire(join(WEB, 'package.json')).resolve('vite')).href);
const server = await createServer({
  root: WEB,
  mode: 'connected',
  envDir: false, // no .env file can replace the values of this run
  cacheDir: 'node_modules/.vite-commerce-qa', // not shared with the demo or an interrupted run of it
  logLevel: 'error',
});
if (!server.config.env.DEV || server.config.env.MODE !== 'connected') {
  throw new Error('The web would open as a demo.');
}
await server.listen();

// The browser opens only after every module of the page is served: until then it would show a blank page.
const origin = `http://127.0.0.1:${server.config.server.port}`;
const pending = ['/src/main.tsx'];
const seen = new Set(pending);
for (let path; (path = pending.pop());) {
  const response = await fetch(origin + path);
  if (!response.ok) throw new Error('The web is incomplete.');
  for (const [, next] of (await response.text()).matchAll(/\bfrom\s*"(\/(?:src|node_modules)\/[^"]+)"/g)) {
    if (!seen.has(next)) pending.push(next);
    seen.add(next);
  }
}
process.once('message', async () => {
  await server.close();
  process.disconnect();
});
process.send('ready');
