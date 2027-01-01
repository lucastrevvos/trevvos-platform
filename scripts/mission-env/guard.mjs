// Guard for the local mission database (ADR 0014). It is separate from the Neon guard of ADR 0010.
// No URL is ever accepted as input: the target is built from a validated local state file, always on loopback.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { requireRunning } from './resources.mjs';

export const ROOT = realpathSync.native(fileURLToPath(new URL('../..', import.meta.url)));
export const BACKEND = join(ROOT, 'src', 'backend');
export const STATE_FILE = join(ROOT, '.mission', 'state.json');

// Blocks of ten ports, below the dynamic range used by Windows and Hyper-V.
export const PORTS = { first: 21000, blocks: 200, size: 10 };
// Effective limits required by ADR 0010, in milliseconds.
export const TIMEOUTS = {
  statement_timeout: 15000,
  lock_timeout: 5000,
  idle_in_transaction_session_timeout: 30000,
};

const STATE_KEYS = ['adminPassword', 'mission', 'nonce', 'password', 'portBlock', 'worktree'];
const MISSION = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SECRET = /^[a-f0-9]{48}$/;

// Variables a child process needs to run. Everything else, including credentials, stays out.
const SYSTEM_VARIABLES = new Set([
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'HOME',
  'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES',
  'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'LANG', 'LC_ALL', 'TERM', 'XDG_RUNTIME_DIR',
]);

/** An error whose message is safe to show. */
export class MissionError extends Error {}

export function systemEnvironment(source = process.env) {
  return Object.fromEntries(Object.entries(source).filter(([name]) => SYSTEM_VARIABLES.has(name.toUpperCase())));
}

export function parseMission(value) {
  const mission = typeof value === 'string' ? value.toLowerCase() : '';
  if (mission.length < 3 || mission.length > 40 || !MISSION.test(mission)) {
    throw new MissionError('Mission must have 3 to 40 letters, digits or single hyphens, for example TREVVOS-AGENTS-003.');
  }
  return mission;
}

/** Everything that identifies the mission resources, derived from the validated state. */
export function describeMission(state) {
  const project = `trevvos-mission-${state.mission}`;
  const database = project.replaceAll('-', '_');
  return {
    project,
    container: `${project}-postgres-1`,
    volume: `${project}_pgdata`,
    network: `${project}_default`,
    database,
    role: `${database}_owner`,
    marker: `trevvos-mission:${state.mission}:${state.nonce}`,
    ports: { database: state.portBlock, api: state.portBlock + 1, web: state.portBlock + 2 },
  };
}

export function validateState(state, { mission, worktree = ROOT }) {
  const fail = (reason) => {
    throw new MissionError(`Mission state is invalid (${reason}). Nothing was changed.`);
  };
  if (!state || typeof state !== 'object' || Array.isArray(state)) fail('not an object');
  if (Object.keys(state).sort().join() !== STATE_KEYS.join()) fail('unexpected or missing fields');
  if (state.mission !== parseMission(mission)) fail('it belongs to another mission');
  if (state.worktree !== worktree) fail('it belongs to another worktree');
  for (const key of ['password', 'adminPassword', 'nonce']) {
    if (typeof state[key] !== 'string' || !SECRET.test(state[key])) fail(`malformed ${key}`);
  }
  const offset = state.portBlock - PORTS.first;
  if (!Number.isInteger(state.portBlock) || offset < 0 || offset % PORTS.size || offset / PORTS.size >= PORTS.blocks) {
    fail('port outside the mission range');
  }
  return state;
}

/** Returns null only when the file does not exist. */
export function readState(mission) {
  let text;
  try {
    text = readFileSync(STATE_FILE, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw new MissionError('Mission state could not be read.');
  }
  let state;
  try {
    state = JSON.parse(text);
  } catch {
    throw new MissionError('Mission state is invalid (not JSON). Nothing was changed.');
  }
  return validateState(state, { mission });
}

export function databaseUrl(state) {
  const { role, database, ports } = describeMission(state);
  return `postgresql://${role}:${state.password}@127.0.0.1:${ports.database}/${database}?sslmode=disable`;
}

let localHost;

function runDocker(args, { env = systemEnvironment(), ...options } = {}) {
  const result = spawnSync('docker', args, { encoding: 'utf8', windowsHide: true, timeout: 120_000, env, ...options });
  if (result.error) throw new MissionError('Docker is not available. Start Docker and try again.');
  return result;
}

/** Accepts only a local endpoint: a remote context would create resources on another machine. */
export function parseDockerHost(result) {
  const host = result.status === 0 ? result.stdout.trim() : '';
  if (!/^(npipe|unix):\/\/\S+$/.test(host)) throw new MissionError('The active Docker context is not local.');
  return host;
}

/** Runs Docker on the endpoint checked by the first call, even if the active context changes later. */
export function docker(args, { env = systemEnvironment(), ...options } = {}) {
  localHost ??= parseDockerHost(runDocker(['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']));
  return runDocker(args, { ...options, env: { ...env, DOCKER_HOST: localHost } });
}

/**
 * The pg driver reads PG* variables even when a URL is given. PGOPTIONS could hide missing
 * database limits from this check, while dbmate and the tests would run without them.
 */
export function assertCleanEnvironment(source = process.env) {
  const names = Object.keys(source).filter((name) => /^(PG|NODE_PG)/i.test(name));
  if (names.length) throw new MissionError(`Remove PostgreSQL variables from the environment: ${names.sort().join(', ')}.`);
}

export function assertDatabase(row, state) {
  const expected = describeMission(state);
  const matches =
    row?.database === expected.database && row.role === expected.role && row.marker === expected.marker &&
    row.superuser === false && Math.floor(Number(row.version) / 10000) === 17;
  if (!matches) throw new MissionError('The database on the mission port is not the mission database. Nothing was changed.');
  for (const [name, value] of Object.entries(TIMEOUTS)) {
    // The source proves that the limit is stored in the database and not set only for this session.
    if (Number(row[name]) !== value || row[`${name}_source`] !== 'database') throw new MissionError(`The effective ${name} is not the one required by ADR 0010.`);
  }
}

/**
 * Validates environment, state, Docker resources and live database, in this order, before any operation.
 * @returns the only URL that mission operations may use.
 */
export async function verifyMissionDatabase(mission) {
  assertCleanEnvironment();
  const state = readState(mission);
  if (!state) throw new MissionError('This worktree has no mission environment. Run "up" first.');
  requireRunning(state, docker);
  const url = databaseUrl(state);
  let Client;
  try {
    ({ Client } = createRequire(join(BACKEND, 'package.json'))('pg'));
  } catch {
    throw new MissionError('Backend dependencies are missing. Run "npm ci" in src/backend.');
  }
  // No timeout options here: this proves the limits come from the database itself.
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000 });
  client.on('error', () => {});
  let row;
  try {
    await client.connect();
    const settings = Object.keys(TIMEOUTS)
      .flatMap((name) => [['setting', name], ['source', `${name}_source`]]
        .map(([column, alias]) => `(SELECT ${column} FROM pg_settings WHERE name = '${name}') AS ${alias}`));
    ({ rows: [row] } = await client.query(`
      SELECT current_database() AS database, current_user AS role, r.rolsuper AS superuser,
             shobj_description(d.oid, 'pg_database') AS marker,
             current_setting('server_version_num') AS version, ${settings.join(', ')}
      FROM pg_database d, pg_roles r
      WHERE d.datname = current_database() AND r.rolname = current_user`));
  } catch {
    throw new MissionError('Could not connect to the mission database with the mission credentials.');
  } finally {
    await client.end().catch(() => {});
  }
  assertDatabase(row, state);
  return { state, url };
}
