// Local environment for the Mercado Livre acceptance (TC-008). See docs/operations/commerce-oauth-qa.md.
// Everything listens on loopback. The OAuth callback only travels through the browser of this computer.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { existsSync } from 'node:fs';
import { createServer as createHttpsServer } from 'node:https';
import { createRequire } from 'node:module';
import { createServer as createTcpServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { BACKEND, MissionError, ROOT, systemEnvironment, verifyMissionDatabase } from '../mission-env/guard.mjs';

export const CALLBACK = '/commerce/channels/mercadolivre/oauth/callback';
const LOOPBACK = '127.0.0.1';
// The Commerce web proxy and the Google client origin are fixed to these ports.
const PORTS = { callback: 443, api: 3000, web: 5174 };
const WEB = join(ROOT, 'src', 'frontend', 'trevvos-commerce');

const USAGE = `Usage: node scripts/commerce-qa/qa.mjs <command> <mission> [options]

  check   verify the isolated database, ports and host, and print the redirect to register
  start   ask for the Mercado Livre secret and start the API, the callback and the web

Options:
  --host <name>               callback host, default localhost. It must resolve only to this computer
  --google-client-id <id>     test web client (start)
  --ml-client-id <id>         test application (start)`;

export function parseOptions(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      host: { type: 'string', default: 'localhost' },
      'google-client-id': { type: 'string' },
      'ml-client-id': { type: 'string' },
    },
  });
  const [command, mission, ...extra] = positionals;
  if (!['check', 'start'].includes(command) || !mission || extra.length) throw new MissionError(USAGE);
  if (!/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(values.host)) throw new MissionError('Invalid --host.');
  const google = values['google-client-id'];
  const ml = values['ml-client-id'];
  if (command === 'start') {
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(google ?? '')) throw new MissionError('Invalid --google-client-id.');
    if (!/^\d+$/.test(ml ?? '')) throw new MissionError('Invalid --ml-client-id.');
  }
  return { command, mission, host: values.host, google, ml, redirect: `https://${values.host}${CALLBACK}` };
}

/** Any other address would deliver the authorization code to another computer. */
export async function assertLoopbackHost(host, resolveHost = lookup) {
  const addresses = await resolveHost(host, { all: true }).catch(() => []);
  const local = ({ address }) => address === '::1' || /^127\./.test(address);
  if (!addresses.length || !addresses.every(local)) {
    throw new MissionError(`${host} must resolve only to this computer.`);
  }
}

async function assertFreePort(port) {
  await new Promise((done, fail) => {
    const probe = createTcpServer();
    probe.once('error', () => fail(new MissionError(`Port ${port} is not available on ${LOOPBACK}.`)));
    probe.listen(port, LOOPBACK, () => probe.close(done));
  });
}

/** Only these values reach the application. Nothing is inherited from the terminal. */
export function applicationEnvironment({ url, google, ml, secret, redirect }) {
  return {
    ...systemEnvironment(),
    NODE_ENV: 'production',
    PORT: String(PORTS.api),
    DATABASE_URL: url,
    TRUST_AZURE_PROXY: 'false',
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    GOOGLE_CLIENT_ID: google,
    VITE_GOOGLE_CLIENT_ID: google,
    ML_ENABLED: 'true',
    ML_CLIENT_ID: ml,
    ML_CLIENT_SECRET: secret,
    ML_REDIRECT_URI: redirect,
    ML_KEY_HEX: randomBytes(32).toString('hex'),
  };
}

/** Route and status only: query strings, bodies, headers and identifiers stay out. */
export function logLine(method, url, status) {
  const path = url.split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id');
  return /^[\w/:.-]*$/.test(path) ? `${method} ${path} ${status}` : `${method} (other) ${status}`;
}

/** The HTTPS listener serves the callback and nothing else. */
export function callbackHandler(application) {
  return (request, response) => {
    if (request.method === 'GET' && request.url.split('?')[0] === CALLBACK) return application(request, response);
    response.writeHead(404, { 'Cache-Control': 'no-store' }).end();
  };
}

/** Self-signed and kept in memory. It is not added to any trust store. */
export function certificate(host) {
  const args = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', `/CN=${host}`,
    '-addext', `subjectAltName=DNS:${host}`, '-keyout', '-', '-out', '-'];
  const git = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true }).stdout?.trim();
  const candidates = ['openssl', ...(git ? [resolve(dirname(dirname(git)), 'bin', 'openssl.exe')] : [])];
  for (const command of candidates) {
    const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
    const key = result.stdout?.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)?.[0];
    const cert = result.stdout?.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
    if (result.status === 0 && key && cert) return { key, cert };
  }
  throw new MissionError('OpenSSL was not found. It is part of Git for Windows.');
}

function askSecret(prompt) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new MissionError('Run "start" in an interactive terminal: the secret is typed, never passed.');
  stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.setEncoding('utf8');
  return new Promise((done, fail) => {
    let value = '';
    const finish = (action) => {
      stdin.off('data', read);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      action();
    };
    function read(chunk) {
      for (const char of chunk) {
        if (char === '\u0003') return finish(() => fail(new MissionError('Cancelled.')));
        if (char === '\r' || char === '\n') return finish(() => done(value.trim()));
        value = char === '\b' || char === '\u007f' ? value.slice(0, -1) : value + char;
      }
    }
    stdin.on('data', read);
  });
}

export async function check({ mission, host }) {
  // ConfigModule and Vite read these files and could bring shared credentials in.
  for (const folder of [BACKEND, WEB]) {
    for (const name of ['.env', '.env.local', '.env.connected', '.env.connected.local']) {
      if (existsSync(join(folder, name))) throw new MissionError(`Remove ${name} from ${folder === WEB ? 'the Commerce web' : 'the backend'} first.`);
    }
  }
  await assertLoopbackHost(host);
  const { url } = await verifyMissionDatabase(mission);
  for (const port of Object.values(PORTS)) await assertFreePort(port);
  const dist = ['dist', 'dist/src'].map((folder) => join(BACKEND, folder)).find((folder) => existsSync(join(folder, 'app.module.js')));
  if (!dist) throw new MissionError('Run "npm run build" in src/backend first.');
  return { url, dist };
}

export async function start(options, secret) {
  const { url, dist } = await check(options);
  const tls = certificate(options.host);
  const environment = applicationEnvironment({ ...options, url, secret });
  for (const name of Object.keys(process.env)) delete process.env[name];
  Object.assign(process.env, environment);
  process.chdir(WEB);

  const load = (folder, name) => import(pathToFileURL(createRequire(join(folder, 'package.json')).resolve(name)).href);
  const { NestFactory } = await load(BACKEND, '@nestjs/core');
  const { AppModule } = await import(pathToFileURL(join(dist, 'app.module.js')).href);
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.use((request, response, next) => {
    const { method, originalUrl } = request;
    response.once('finish', () => console.log(logLine(method, originalUrl, response.statusCode)));
    next();
  });
  await app.listen(PORTS.api, LOOPBACK);

  const callback = createHttpsServer(tls, callbackHandler(app.getHttpAdapter().getInstance()));
  await new Promise((done, fail) => callback.once('error', fail).listen(PORTS.callback, LOOPBACK, done));
  const { createServer } = await load(WEB, 'vite');
  const web = await createServer({ root: WEB, mode: 'connected', logLevel: 'error' });
  await web.listen();
  return {
    app,
    async stop() {
      callback.closeAllConnections();
      await Promise.allSettled([web.close(), new Promise((done) => callback.close(done)), app.close()]);
    },
  };
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.command === 'check') {
    await check(options);
    console.log(`Ready. Nothing was started.\nRedirect to register: ${options.redirect}`);
    return;
  }
  const secret = await askSecret('Mercado Livre client secret (hidden): ');
  if (!secret) throw new MissionError('The secret is empty.');
  const environment = await start(options, secret);
  console.log(`Web: http://${LOOPBACK}:${PORTS.web}\nRedirect: ${options.redirect}\nCtrl+C stops everything and discards the keys.`);
  process.once('SIGINT', () => environment.stop().then(() => process.exit(0)));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    // Other errors can carry connection details.
    console.error(error instanceof MissionError ? error.message : 'Unexpected failure. Nothing sensitive is printed here.');
    process.exit(1);
  });
}
