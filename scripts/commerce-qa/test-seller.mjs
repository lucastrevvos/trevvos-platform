// Creates ONE Mercado Livre test seller for TC-008, once. See docs/operations/commerce-oauth-qa.md.
// It never touches the Commerce application or its database, and keeps tokens in memory only.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { MissionError, ROOT, systemEnvironment } from '../mission-env/guard.mjs';
import {
  CALLBACK, PORTS, askSecret, assertFreePort, assertPrivateHost, callbackHandler, certificate, checkSecret, endProcess,
  listenCallback, openBrowser, stopAll,
} from './qa.mjs';

const API = 'https://api.mercadolibre.com';
const SITE = 'MLB';
// The provider maps POST to this scope. Without the parameter, it grants everything the application has.
const SCOPE = 'write';
// Accepted by the owner on Issue #68, only for the test application and only to create the test seller:
// the provider answered this exact set to a request for "write". Any other set is refused.
export const EXCEPTION = {
  clientId: '5143600153406833',
  scopes: [
    'offline_access', 'read', 'write',
    'urn:global:admin:info:/read-only', 'urn:global:admin:info:/read-write',
    'urn:global:admin:oauth:/read-only', 'urn:global:admin:oauth:/read-write',
    'urn:global:admin:users:/read-only',
  ],
};
const REVIEW = 'Review the access of the test application in the owner account, under authorized applications.';
const USAGE = `Usage: node scripts/commerce-qa/test-seller.mjs create --ml-client-id <id> [--host <name>]
       node scripts/commerce-qa/test-seller.mjs show

  create  authorize with the owner account and create one test seller. It never repeats the request
  show    show the saved credentials again, only on the screen and for this Windows user`;

export function parseOptions(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: { host: { type: 'string', default: 'commerce-qa.test' }, 'ml-client-id': { type: 'string' } },
  });
  const [command, ...extra] = positionals;
  if (!['create', 'show'].includes(command) || extra.length) throw new MissionError(USAGE);
  const { host, 'ml-client-id': clientId } = values;
  if (!/^[a-z0-9]+([.-][a-z0-9]+)*$/.test(host) || !host.includes('.')) throw new MissionError('Invalid --host.');
  if (command === 'create' && !/^\d+$/.test(clientId ?? '')) throw new MissionError('Invalid --ml-client-id.');
  return { command, host, clientId, redirect: `https://${host}${CALLBACK}` };
}

/** Windows data protection: only this user on this computer can read the result. Values travel by stdin. */
function protect(action, bytes) {
  const script = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security;
    $data=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim());
    [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${action}($data,$null,'CurrentUser'))`;
  const result = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], {
    input: bytes.toString('base64'), encoding: 'utf8', windowsHide: true, env: systemEnvironment(), timeout: 30_000,
  });
  const output = result.stdout?.trim();
  if (result.status !== 0 || !output) throw new MissionError('Windows data protection is not available.');
  return Buffer.from(output, 'base64');
}

export function createStore(folder = join(ROOT, '.mission')) {
  const marker = join(folder, 'test-seller.json');
  const credentials = join(folder, 'test-seller.protected');
  return {
    /** Runs before any authorization: a password that cannot be saved must not be created. */
    prepare() {
      if (existsSync(marker) || existsSync(credentials)) {
        throw new MissionError('A test seller was already requested in this worktree. This command never repeats the request.');
      }
      const sample = randomBytes(16);
      if (!protect('Unprotect', protect('Protect', sample)).equals(sample)) {
        throw new MissionError('Windows data protection is not available.');
      }
      mkdirSync(folder, { recursive: true });
    },
    // Exclusive creation: two simultaneous runs cannot both send the request.
    requested: () => writeFileSync(marker, JSON.stringify({ requestedAt: new Date().toISOString() }), { flag: 'wx' }),
    refused: () => rmSync(marker),
    save: (seller) => writeFileSync(credentials, protect('Protect', Buffer.from(JSON.stringify(seller))), { flag: 'wx' }),
    load() {
      if (!existsSync(credentials)) throw new MissionError('There are no saved credentials in this worktree.');
      return JSON.parse(protect('Unprotect', readFileSync(credentials)).toString('utf8'));
    },
  };
}

/** Ctrl+C counts as an empty answer, so the steps that follow still run. */
async function ask(question) {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  const stop = new AbortController();
  reader.once('SIGINT', () => stop.abort());
  try {
    return await reader.question(question, { signal: stop.signal });
  } catch (error) {
    if (stop.signal.aborted) return '';
    throw error;
  } finally {
    reader.close();
  }
}

const terminal = {
  askSecret,
  async confirm(question, word) {
    return (await ask(`${question}\nType ${word} to confirm, or Enter to skip: `)).trim() === word;
  },
  /** Erases the screen and its history. After an alternate screen, Windows can refuse the next question (EPIPE). */
  async show(lines) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new MissionError('Credentials are shown only in an interactive terminal.');
    const clear = '\u001b[2J\u001b[3J\u001b[H';
    process.stdout.write(clear);
    try {
      await ask(`${lines.join('\n')}\n\nStore them in your password manager. Enter clears this window and its history. `);
    } finally {
      process.stdout.write(clear);
    }
  },
};

/** One consent in the dedicated browser, which is closed and erased before anything else happens. */
export async function authorize({ host, clientId, redirect }, { resolveHost, open = openBrowser, limit = 600_000 } = {}) {
  await assertPrivateHost(host, resolveHost);
  await assertFreePort(PORTS.callback);
  const [state, verifier] = [randomBytes(32).toString('base64url'), randomBytes(32).toString('base64url')];
  const url = new URL('https://auth.mercadolivre.com.br/authorization');
  url.search = new URLSearchParams({
    response_type: 'code', client_id: clientId, redirect_uri: redirect, state, scope: SCOPE,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
  }).toString();

  let deliver;
  let used = false;
  const received = new Promise((done) => { deliver = done; });
  const answer = (response, status, text, headers = {}) => response
    .writeHead(status, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...headers })
    .end(text);
  const tls = certificate(host);
  const callback = await listenCallback(tls, callbackHandler((request, response) => {
    const query = new URL(request.url, redirect).searchParams;
    if (![...query].length) return answer(response, 200, 'Return to the terminal.');
    if (used || query.get('state') !== state) return answer(response, 400, 'Invalid or expired authorization.');
    used = true;
    // The redirect takes the code out of the address bar. The server closes only after it is delivered.
    response.once('close', () => setTimeout(deliver, 500, query.get('code') ?? ''));
    return answer(response, 303, '', { Location: CALLBACK });
  }));
  const steps = { callback: callback.close };
  let timer;
  let code;
  // Ctrl+C must still erase the profile, which holds the session of the owner.
  const cancel = () => deliver('');
  process.on('SIGINT', cancel);
  try {
    const browser = open({ host, cert: tls.cert, url: url.href });
    steps.browser = browser.close;
    const expired = new Promise((done) => { timer = setTimeout(done, limit); });
    code = await Promise.race([received, browser.closed.then(() => (used ? received : undefined)), expired]);
  } finally {
    clearTimeout(timer);
    await stopAll(steps, 30_000).finally(() => process.off('SIGINT', cancel));
  }
  if (!code || !/^\S{1,2048}$/.test(code)) throw new MissionError('The authorization was not completed. No test seller was requested.');
  return { code, verifier };
}

async function call(request, method, path, { token, form, json } = {}) {
  const response = await request(API + path, {
    method,
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? new URLSearchParams(form) : json && JSON.stringify(json),
  });
  return { status: response.status, date: Date.parse(response.headers.get('date')), data: await response.json().catch(() => null) };
}

// Only these fixed words may be printed. The rest of an answer can carry private data.
const PROVIDER_CODES = new Set(['invalid_client', 'invalid_grant', 'invalid_scope', 'invalid_request', 'unsupported_grant_type',
  'unauthorized_client', 'unauthorized_application', 'invalid_operator_user_id', 'forbidden', 'local_rate_limited', 'unauthorized_scopes']);
const NETWORK_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'UND_ERR_SOCKET',
  'UND_ERR_CONNECT_TIMEOUT', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'CERT_HAS_EXPIRED']);

/** Turns a network failure into a result, so that it can be described. */
const attempt = (...args) => call(...args).catch((error) => {
  if (error?.name === 'TimeoutError') return { failure: 'timeout' };
  const code = error?.cause?.code ?? error?.code;
  return { failure: NETWORK_CODES.has(code) ? code : 'other network failure' };
});

function diagnose({ failure, status, data }) {
  if (failure) return `no answer: ${failure}`;
  if (!data || typeof data !== 'object') return `HTTP ${status}, answer is not JSON`;
  const code = [data.error, data.code, data.message].find((value) => PROVIDER_CODES.has(value));
  return `HTTP ${status}, ${code ?? 'code not recognized'}`;
}

const sameSet = (left, right) => left.length === right.length && left.every((value) => right.includes(value));

const filled = (value) => typeof value === 'string' && value.trim() !== '';

async function exchange(request, { clientId, redirect }, secret, { code, verifier }, log) {
  const result = await attempt(request, 'POST', '/oauth/token', {
    form: {
      grant_type: 'authorization_code', client_id: clientId, client_secret: secret, code, redirect_uri: redirect, code_verifier: verifier,
    },
  });
  const { access_token: token, user_id: userId, scope, refresh_token: refresh } = result.data ?? {};
  const invalid = [!filled(token) && 'access_token', !/^[1-9]\d{0,19}$/.test(String(userId)) && 'user_id'].filter(Boolean);
  if (result.status !== 200 || invalid.length) {
    const reason = result.status === 200 && result.data ? `HTTP 200, without a valid ${invalid.join(' and ')}` : diagnose(result);
    throw new MissionError(`Mercado Livre did not return a valid token (${reason}). No test seller was requested.`);
  }
  const granted = filled(scope) ? [...new Set(scope.trim().split(/\s+/))] : [];
  const minimum = sameSet(granted, [SCOPE]) && !refresh;
  const excepted = clientId === EXCEPTION.clientId && sameSet(granted, EXCEPTION.scopes);
  if (!minimum && !excepted) {
    const names = granted.filter((name) => /^[\w:./-]{1,80}$/.test(name)).slice(0, 10).join(' ') || 'not informed';
    throw new MissionError(`The permissions are neither exactly "${SCOPE}" nor the accepted exception (granted: ${names}${refresh ? '; with offline access' : ''}). No test seller was requested. Stop and ask for a decision on the Issue.`);
  }
  if (excepted) log('The provider granted more than requested: exactly the set accepted on Issue #68. Only the steps of this command use it.');
  // The refresh token is dropped here: it is never returned, stored or used.
  return { token, userId: String(userId) };
}

/** Sent once. Anything but a clear answer keeps the marker, which blocks another request. */
export async function requestSeller(request, token, store) {
  store.requested();
  const result = await attempt(request, 'POST', '/users/test_user', { token, json: { site_id: SITE } });
  if (result.status >= 400 && result.status < 500 && result.status !== 408) {
    store.refused();
    throw new MissionError(`Mercado Livre refused the request (${diagnose(result)}). No test seller was created.`);
  }
  const { id, nickname, password, email } = result.data ?? {};
  if (!(result.status >= 200 && result.status <= 299) || !/^\d+$/.test(String(id)) || !filled(nickname) || !filled(password)) {
    throw new MissionError(`The result is UNKNOWN (${diagnose(result)}): a test seller may exist without known credentials. Do not repeat it. Record this on the Issue, without response data.`);
  }
  return { id: String(id), nickname, password, ...(filled(email) ? { email } : {}) };
}

/** Only a grant that started during this run may be offered for removal. */
export async function isNewGrant(request, { token, userId }, clientId, elapsed) {
  const result = await call(request, 'GET', `/users/${userId}/applications`, { token }).catch(() => null);
  if (result?.status !== 200 || !Array.isArray(result.data)) return false;
  const grants = result.data.filter((grant) => String(grant?.app_id) === clientId);
  return grants.length === 1 && Date.parse(grants[0].date_created) >= result.date - elapsed() - 5000;
}

const describe = (seller) => Object.entries(seller)
  // Provider text must not control the terminal.
  .map(([name, value]) => `${name}: ${String(value).replace(/[^\x20-\x7e\u00a0-\uffff]/g, '?')}`);

export async function create(options, {
  store = createStore(), ui = terminal, request = fetch, log = console.log, ...browser
} = {}) {
  store.prepare();
  const secret = checkSecret(await ui.askSecret('Mercado Livre client secret (hidden): '));
  // From the consent on, Ctrl+C only cancels what was not requested yet: ending the process at once could hide
  // an authorization that remains, or lose the only copy of the password.
  let interrupted = false;
  const interrupt = () => { interrupted = true; };
  const proceed = () => { if (interrupted) throw new MissionError('Cancelled. No test seller was requested.'); };
  process.on('SIGINT', interrupt);
  let consent = false; // the browser opened, so the owner may have authorized
  let settled = false; // the end of the authorization was already reported
  try {
    const begin = performance.now();
    const open = (target) => {
      const tab = (browser.open ?? openBrowser)(target);
      consent = true;
      return tab;
    };
    log('Sign in with the OWNER account and authorize only the test application. The browser closes by itself.');
    const code = await authorize(options, { ...browser, open });
    proceed();
    const grant = await exchange(request, options, secret, code, log);
    const isNew = await isNewGrant(request, grant, options.clientId, () => performance.now() - begin);

    let failure;
    try {
      proceed();
      const confirmed = await ui.confirm('This creates ONE test seller (MLB) in the owner account. It cannot be deleted.', 'CREATE');
      proceed();
      if (!confirmed) throw new MissionError('Cancelled. No test seller was requested.');
      const seller = await requestSeller(request, grant.token, store);
      let saved = true;
      try { store.save(seller); } catch { saved = false; }
      await ui.show([...(saved ? [] : ['NOT SAVED: this is the only time the password is shown.']), ...describe(seller)]);
      if (!saved) throw new MissionError('The test seller was created, but its credentials were not saved on this computer.');
      log('Test seller created. Credentials saved for this Windows user: use "show" to see them again.');
    } catch (error) {
      failure = error;
    }

    if (!isNew) {
      log(`The authorization was kept: it could not be proven to be new. ${REVIEW}`);
    } else if (await ui.confirm('Remove the temporary authorization of the owner account?\nOnly if the owner had NEVER authorized this application before: other uses of it would stop.', 'REVOKE').catch(() => false)) {
      const result = await call(request, 'DELETE', `/users/${grant.userId}/applications/${options.clientId}`, { token: grant.token }).catch(() => null);
      log(result?.status === 200 ? 'Temporary authorization removed.' : `The authorization was NOT removed. ${REVIEW}`);
      if (result?.status !== 200) failure ??= new MissionError('Finish the removal by hand.');
    } else {
      log(`The authorization was kept. ${REVIEW}`);
    }
    settled = true;
    if (failure) throw failure;
  } finally {
    process.off('SIGINT', interrupt);
    if (consent && !settled) log(`The authorization of the owner account MAY REMAIN. Nothing was removed automatically. ${REVIEW}`);
  }
}

export async function execute(argv, overrides = {}) {
  try {
    const options = parseOptions(argv);
    if (process.platform !== 'win32') throw new MissionError('This command needs Windows data protection.');
    if (options.command === 'create') await create(options, overrides);
    else await (overrides.ui ?? terminal).show(describe((overrides.store ?? createStore()).load()));
    return 0;
  } catch (error) {
    console.error(error instanceof MissionError ? error.message : 'Unexpected failure. Nothing sensitive is printed here.');
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  endProcess(await execute(process.argv.slice(2)));
}
