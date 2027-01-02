// Local environment for the Mercado Livre acceptance (TC-008). See docs/operations/commerce-oauth-qa.md.
// Everything listens on loopback. Only the dedicated browser opened here knows the callback host.
import { fork, spawn, spawnSync } from 'node:child_process';
import { X509Certificate, createHash, randomBytes } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { existsSync, mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { createServer as createHttpsServer } from 'node:https';
import { createRequire } from 'node:module';
import { createServer as createTcpServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { BACKEND, MissionError, ROOT, systemEnvironment, verifyMissionDatabase } from '../mission-env/guard.mjs';

export const CALLBACK = '/commerce/channels/mercadolivre/oauth/callback';
const LOOPBACK = '127.0.0.1';
// The Commerce web proxy and the Google client origin are fixed to these ports.
export const PORTS = { callback: 443, api: 3000, web: 5174 };
const WEB = join(ROOT, 'src', 'frontend', 'trevvos-commerce');

const USAGE = `Usage: node scripts/commerce-qa/qa.mjs <check|start> <mission> [options]
       node scripts/commerce-qa/qa.mjs probe [--host <name>]

  check   verify the isolated database, ports and host, and print the redirect to register
  probe   open the callback address in the dedicated browser, without database, OAuth or secrets
  start   ask for the Mercado Livre secret and start the API, the callback and the web

Options:
  --host <name>               callback host, default commerce-qa.test. It must not exist in public DNS
  --google-client-id <id>     test web client (start)
  --ml-client-id <id>         test application (start)`;

export function parseOptions(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      host: { type: 'string', default: 'commerce-qa.test' },
      'google-client-id': { type: 'string' },
      'ml-client-id': { type: 'string' },
    },
  });
  const [command, mission, ...extra] = positionals;
  if (!['check', 'probe', 'start'].includes(command) || extra.length || Boolean(mission) === (command === 'probe')) throw new MissionError(USAGE);
  if (!/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(values.host) || !values.host.includes('.')) throw new MissionError('Invalid --host.');
  const google = values['google-client-id'];
  const ml = values['ml-client-id'];
  if (command === 'start') {
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(google ?? '')) throw new MissionError('Invalid --google-client-id.');
    if (!/^\d+$/.test(ml ?? '')) throw new MissionError('Invalid --ml-client-id.');
  }
  return { command, mission, host: values.host, google, ml, redirect: `https://${values.host}${CALLBACK}` };
}

/**
 * Outside the dedicated browser the name must lead nowhere, or exactly to the callback address.
 * A public address would receive the authorization code if the URL were opened anywhere else.
 */
export async function assertPrivateHost(host, resolveHost = lookup) {
  let addresses;
  try {
    addresses = await resolveHost(host, { all: true });
  } catch (error) {
    if (error.code === 'ENOTFOUND') return;
    throw new MissionError(`Could not verify that ${host} is private. Check the DNS connection.`);
  }
  if (!addresses.length || !addresses.every(({ address }) => address === LOOPBACK)) {
    throw new MissionError(`${host} resolves to another address. Choose a name that does not exist in public DNS.`);
  }
}

export async function assertFreePort(port) {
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

/** The browser skips every check for the key it is given, so the name is verified here. */
export function assertCertificate(cert, host) {
  const { subjectAltName, validFrom, validTo } = new X509Certificate(cert);
  const now = Date.now();
  if (subjectAltName !== `DNS:${host}` || Date.parse(validFrom) > now || Date.parse(validTo) <= now) {
    throw new MissionError(`The temporary certificate is not valid only for ${host}. The browser was not opened.`);
  }
}

/** Tries to stop every component, then reports all failures without their details. */
export async function stopAll(steps, limit = 20_000) {
  const failures = [];
  await Promise.all(Object.entries(steps).map(async ([name, stop]) => {
    let timer;
    try {
      const expired = new Promise((done, fail) => { timer = setTimeout(() => fail(new Error('timeout')), limit); });
      await Promise.race([(async () => stop())(), expired]);
    } catch (error) {
      failures.push(error instanceof MissionError ? error.message : `The ${name} did not stop correctly.`);
    } finally {
      clearTimeout(timer);
    }
  }));
  if (failures.length) throw new MissionError(failures.join('\n'));
}

export function browserArguments({ host, cert, profile, url }) {
  const key = new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' });
  return [
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-sync',
    `--host-resolver-rules=MAP ${host} ${LOOPBACK}`,
    // An exception for this key, not exclusive pinning: normally valid certificates are still accepted,
    // and the name is not checked for this key. See assertCertificate.
    `--ignore-certificate-errors-spki-list=${createHash('sha256').update(key).digest('base64')}`,
    // A proxy would resolve the name elsewhere.
    '--no-proxy-server',
    url,
  ];
}

function findBrowser() {
  const executable = ['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA']
    .flatMap((name) => (process.env[name]
      ? ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map((path) => join(process.env[name], path))
      : []))
    .find((path) => existsSync(path));
  if (!executable) throw new MissionError('Chrome or Edge was not found.');
  return executable;
}

/** Opens a browser with a temporary profile, without the secrets of this process. */
export function openBrowser({ host, cert, url }, { extra = [], executable = findBrowser(), remove = rm } = {}) {
  assertCertificate(cert, host);
  const profile = mkdtempSync(join(tmpdir(), 'trevvos-commerce-qa-'));
  const child = spawn(executable, [...extra, ...browserArguments({ host, cert, profile, url })], {
    env: systemEnvironment(), stdio: ['ignore', extra.length ? 'pipe' : 'ignore', 'ignore'],
  });
  let opened = true;
  const closed = new Promise((done) => child.once('exit', done).on('error', () => {
    opened = child.pid !== undefined;
    if (!opened) done();
  }));
  return {
    child,
    closed,
    profile,
    async close() {
      if (child.pid && child.exitCode === null) child.kill();
      await closed;
      try {
        // Child processes of the browser can hold files for a moment. The wait grows at each attempt.
        await remove(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
      } catch {
        throw new MissionError(`The browser profile was NOT removed and can hold the test session. Close that browser and delete only the folder ${basename(profile)} from the temporary directory.`);
      }
      if (!opened) throw new MissionError('The browser did not open.');
    },
  };
}

export async function listenCallback(tls, handler) {
  const server = createHttpsServer(tls, handler);
  await new Promise((done, fail) => server.once('error', fail).listen(PORTS.callback, LOOPBACK, done));
  return {
    close() {
      server.closeAllConnections();
      return new Promise((done, fail) => server.close((error) => (error ? fail(error) : done())));
    },
  };
}

/** Proves that the browser reaches this process through the callback address. */
export async function probe({ host, redirect }, { resolveHost, browser: settings } = {}) {
  await assertPrivateHost(host, resolveHost);
  await assertFreePort(PORTS.callback);
  const code = randomBytes(4).toString('hex');
  const tls = certificate(host);
  const callback = await listenCallback(tls, callbackHandler((request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end(`Trevvos QA ${code}`);
  }));
  let browser;
  try {
    browser = openBrowser({ host, cert: tls.cert, url: redirect }, settings);
  } catch (error) {
    await callback.close();
    throw error;
  }
  return { code, browser, stop: () => stopAll({ browser: browser.close, callback: callback.close }) };
}

/** In a hidden prompt, a key such as Ctrl+V can arrive as an invisible character instead of pasting. */
export function checkSecret(value) {
  const secret = value.trim();
  if (!secret) throw new MissionError('The secret is empty.');
  if (!/^[\x21-\x7e]+$/.test(secret)) {
    throw new MissionError('The secret has invisible or invalid characters. If Ctrl+V did not paste it, use the right mouse button. Nothing was sent.');
  }
  return secret;
}

/** On Windows, process.exit() right after a fetch can crash Node (nodejs/node#56645). Let it end by itself. */
export function endProcess(code, limit = 10_000) {
  process.exitCode = code;
  setTimeout(() => process.exit(code), limit).unref();
}

export function askSecret(prompt) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) throw new MissionError('Run this command in an interactive terminal: the secret is typed, never passed.');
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
        if (char === '\r' || char === '\n') {
          return finish(() => {
            try {
              const secret = checkSecret(value);
              stdout.write(`${secret.length} characters received. Compare with the length of the original.\n`);
              done(secret);
            } catch (error) {
              fail(error);
            }
          });
        }
        value = char === '\b' || char === '\u007f' ? value.slice(0, -1) : value + char;
      }
    }
    stdin.on('data', read);
  });
}

export async function check({ mission, host }, { resolveHost } = {}) {
  // ConfigModule and Vite read these files and could bring shared credentials in.
  for (const folder of [BACKEND, WEB]) {
    for (const name of ['.env', '.env.local', '.env.connected', '.env.connected.local']) {
      if (existsSync(join(folder, name))) throw new MissionError(`Remove ${name} from ${folder === WEB ? 'the Commerce web' : 'the backend'} first.`);
    }
  }
  await assertPrivateHost(host, resolveHost);
  const { url } = await verifyMissionDatabase(mission);
  for (const port of Object.values(PORTS)) await assertFreePort(port);
  const dist = ['dist', 'dist/src'].map((folder) => join(BACKEND, folder)).find((folder) => existsSync(join(folder, 'app.module.js')));
  if (!dist) throw new MissionError('Run "npm run build" in src/backend first.');
  return { url, dist };
}

/** The web gets its own process and environment: no secret, database address or production mode of the backend. */
export function webEnvironment({ google }) {
  return { ...systemEnvironment(), NODE_ENV: 'development', VITE_GOOGLE_CLIENT_ID: google };
}

export async function startWeb(environment, limit = 30_000) {
  const child = fork(fileURLToPath(new URL('web.mjs', import.meta.url)), [], { env: environment, execArgv: [], windowsHide: true });
  const exited = new Promise((done) => child.once('exit', done).once('error', done));
  const within = (promise) => {
    let timer;
    const expired = new Promise((done, fail) => { timer = setTimeout(() => fail(new Error('timeout')), limit); });
    return Promise.race([promise, expired]).finally(() => clearTimeout(timer));
  };
  const kill = async () => { child.kill('SIGKILL'); await exited; };
  try {
    await within(Promise.race([
      new Promise((done) => child.once('message', done)),
      exited.then(() => { throw new Error('exited'); }),
    ]));
  } catch {
    await kill();
    throw new MissionError('The Commerce web did not start in connected mode.');
  }
  return {
    child,
    async close() {
      if (child.connected) child.send('stop', () => {});
      try { await within(exited); } catch (error) { await kill(); throw error; }
    },
  };
}

export async function start(options, secret, overrides) {
  const { url, dist } = await check(options, overrides);
  const tls = certificate(options.host);
  const environment = applicationEnvironment({ ...options, url, secret });
  for (const name of Object.keys(process.env)) delete process.env[name];
  Object.assign(process.env, environment);
  process.chdir(WEB);

  const load = (folder, name) => import(pathToFileURL(createRequire(join(folder, 'package.json')).resolve(name)).href);
  const steps = {};
  const stop = () => stopAll(steps);
  try {
    const { NestFactory } = await load(BACKEND, '@nestjs/core');
    const { AppModule } = await import(pathToFileURL(join(dist, 'app.module.js')).href);
    const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
    steps.api = () => app.close();
    app.use((request, response, next) => {
      const { method, originalUrl } = request;
      response.once('finish', () => console.log(logLine(method, originalUrl, response.statusCode)));
      next();
    });
    await app.listen(PORTS.api, LOOPBACK);

    const callback = await listenCallback(tls, callbackHandler(app.getHttpAdapter().getInstance()));
    steps.callback = callback.close;
    const web = await startWeb(webEnvironment(options));
    steps.web = web.close;
    return { app, cert: tls.cert, stop };
  } catch (error) {
    await stop().catch((failure) => console.error(failure.message));
    throw error;
  }
}

async function finish(browser, steps) {
  // Repeated Ctrl+C must not interrupt the removal of the profile.
  const close = () => browser.child.kill();
  process.on('SIGINT', close);
  try {
    await browser.closed;
    await stopAll(steps, 30_000);
  } finally {
    process.off('SIGINT', close);
  }
  console.log('Everything stopped and the browser profile was removed.');
}

/** Returns the exit code. Only messages known to be safe are printed. */
export async function execute(argv, overrides) {
  try {
    await run(argv, overrides);
    return 0;
  } catch (error) {
    // Other errors can carry connection details.
    console.error(error instanceof MissionError ? error.message : 'Unexpected failure. Nothing sensitive is printed here.');
    return 1;
  }
}

async function run(argv, overrides) {
  const options = parseOptions(argv);
  if (options.command === 'check') {
    await check(options, overrides);
    console.log(`Ready. Nothing was started.\nRedirect to register: ${options.redirect}`);
    return;
  }
  if (options.command === 'probe') {
    const test = await probe(options, overrides);
    console.log(`The browser must show: Trevvos QA ${test.code}\nAddress: ${options.redirect}\nClose the browser to finish.`);
    await finish(test.browser, { test: test.stop });
    return;
  }
  const secret = await askSecret('Mercado Livre client secret (hidden): ');
  if (!secret) throw new MissionError('The secret is empty.');
  const environment = await start(options, secret, overrides);
  const url = `http://${LOOPBACK}:${PORTS.web}`;
  let browser;
  try {
    browser = openBrowser({ host: options.host, cert: environment.cert, url }, overrides?.browser);
  } catch (error) {
    await environment.stop();
    throw error;
  }
  console.log(`Use only the browser that was opened: ${url}\nRedirect: ${options.redirect}\nClose it or press Ctrl+C to finish, and wait for the confirmation.`);
  await finish(browser, { browser: browser.close, environment: environment.stop });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  endProcess(await execute(process.argv.slice(2)));
}
