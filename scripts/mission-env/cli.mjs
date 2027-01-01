#!/usr/bin/env node
// Isolated local environment for one mission (ADR 0014). See docs/operations/mission-environments.md.
import { spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, realpathSync, rmdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect, createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import {
  BACKEND, MissionError, PORTS, ROOT, STATE_FILE, TIMEOUTS, assertLocalDocker, describeMission, docker,
  findResources, inspectContainer, parseMission, readState, systemEnvironment, verifyMissionDatabase,
} from './guard.mjs';

const COMPOSE_FILE = fileURLToPath(new URL('./compose.yml', import.meta.url));
const USAGE = `Usage: node scripts/mission-env/cli.mjs <command> <mission>
  create <mission> --branch <name> [--base origin/main]   create the mission worktree and branch
  up <mission>        create or start the mission database (safe to repeat)
  status <mission>    verify the environment and show its ports
  migrate <mission>   apply migrations to the mission database
  e2e <mission> [test file filters]   run the backend E2E tests on the mission database
  stop <mission>      stop the database and keep its data
  cleanup <mission>   only print the commands that remove the mission resources`;

function git(args, cwd = ROOT) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', windowsHide: true });
  return { ok: result.status === 0, out: (result.stdout ?? '').trim() };
}

const commonDirectory = () => realpathSync.native(resolve(ROOT, git(['rev-parse', '--git-common-dir']).out));

function create(mission, { branch, base = 'origin/main' }) {
  if (!branch || branch.startsWith('-') || !git(['check-ref-format', '--branch', branch]).ok) {
    throw new MissionError('create requires a valid --branch.');
  }
  const target = join(dirname(dirname(commonDirectory())), 'trevvos-worktrees', mission);
  const branchExists = git(['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).ok;
  if (existsSync(target)) {
    const same = git(['rev-parse', '--show-toplevel'], target);
    const reusable =
      same.ok && realpathSync.native(same.out) === realpathSync.native(target) &&
      realpathSync.native(resolve(target, git(['rev-parse', '--git-common-dir'], target).out)) === commonDirectory() &&
      git(['branch', '--show-current'], target).out === branch;
    if (!reusable) throw new MissionError(`${target} already exists and is not this mission on ${branch}.`);
    console.log(`Worktree already prepared: ${target}`);
    return;
  }
  if (branchExists || git(['show-ref', '--verify', '--quiet', `refs/remotes/origin/${branch}`]).ok) {
    throw new MissionError(`Branch ${branch} already exists. Coordinate before reusing it.`);
  }
  const commit = git(['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`]);
  if (!commit.ok) throw new MissionError('The base does not exist. Run "git fetch origin" and check --base.');
  if (!git(['worktree', 'add', '--no-track', '-b', branch, target, commit.out]).ok) {
    throw new MissionError('git worktree add failed.');
  }
  console.log(`Worktree: ${target}\nBranch:   ${branch}\nBase:     ${base} at ${commit.out}`);
}

// One lock for all worktrees of this clone: port choice and container creation must not interleave.
async function withLock(action) {
  const lock = join(commonDirectory(), 'trevvos-mission.lock');
  const deadline = Date.now() + 90_000;
  for (;;) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw new MissionError('Could not create the mission lock.');
      if (Date.now() > deadline) throw new MissionError(`Another "up" holds ${lock}. If none is running, remove that empty folder.`);
      await sleep(500);
    }
  }
  try {
    return await action();
  } finally {
    rmdirSync(lock);
  }
}

async function isPortFree(port) {
  const answered = await new Promise((done) => {
    const socket = connect({ host: '127.0.0.1', port });
    const finish = (value) => { socket.destroy(); done(value); };
    socket.setTimeout(1000, () => finish(false)).once('connect', () => finish(true)).once('error', () => finish(false));
  });
  if (answered) return false;
  return new Promise((done) => {
    const server = createServer().once('error', () => done(false));
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => server.close(() => done(true)));
  });
}

async function choosePortBlock(mission) {
  // Stopped missions do not hold their ports, so their reservations come from the container labels.
  const labels = docker(['ps', '-a', '--filter', 'label=com.trevvos.port-block', '--format', '{{.Label "com.trevvos.port-block"}}']);
  if (labels.status !== 0) throw new MissionError('Docker did not list the mission containers.');
  const reserved = new Set(labels.stdout.split(/\r?\n/).filter(Boolean).map(Number));
  const start = createHash('sha256').update(mission).digest().readUInt32BE(0) % PORTS.blocks;
  for (let step = 0; step < PORTS.blocks; step += 1) {
    const block = PORTS.first + ((start + step) % PORTS.blocks) * PORTS.size;
    if (reserved.has(block)) continue;
    if ((await Promise.all([0, 1, 2].map((offset) => isPortFree(block + offset)))).every(Boolean)) return block;
  }
  throw new MissionError('No free port block for this mission.');
}

function redact(text, state) {
  return text.replaceAll(state.password, '***').replaceAll(state.adminPassword, '***');
}

function compose(state, args) {
  const { project, ports } = describeMission(state);
  const result = docker(['compose', '-p', project, '-f', COMPOSE_FILE, ...args], {
    env: {
      ...systemEnvironment(),
      COMPOSE_DISABLE_ENV_FILE: '1',
      MISSION_ID: state.mission,
      MISSION_NONCE: state.nonce,
      MISSION_ADMIN_PASSWORD: state.adminPassword,
      MISSION_DB_PORT: String(ports.database),
      MISSION_PORT_BLOCK: String(state.portBlock),
    },
  });
  if (result.status !== 0) {
    console.error(redact(result.stderr, state).trim().split(/\r?\n/).slice(-3).join('\n'));
    throw new MissionError(`docker compose ${args[0]} failed for ${project}. Existing data was kept.`);
  }
}

function adminSql(containerId, state, sql) {
  // SQL goes through stdin, so the password never appears in a command line.
  const result = docker(['exec', '-i', containerId, 'psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], { input: sql });
  if (result.status !== 0) {
    console.error(redact(result.stderr, state).trim());
    throw new MissionError('Could not configure the mission database.');
  }
  return result.stdout.trim();
}

function configureDatabase(containerId, state) {
  const { database, role, marker } = describeMission(state);
  const found = adminSql(containerId, state, `SELECT coalesce(shobj_description(oid, 'pg_database'), '') FROM pg_database WHERE datname = '${database}';\nSELECT 'end';`);
  // The marker is written last, so an interrupted setup has an empty one and can be completed.
  if (![`${marker}\nend`, '\nend', 'end'].includes(found.replaceAll('\r', ''))) {
    throw new MissionError('The database belongs to another mission. Nothing was changed.');
  }
  adminSql(containerId, state, `
    SELECT 'CREATE ROLE ${role}' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') \\gexec
    ALTER ROLE ${role} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${state.password}';
    SELECT 'CREATE DATABASE ${database} OWNER ${role}' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${database}') \\gexec
    REVOKE ALL ON DATABASE ${database} FROM PUBLIC;
    ${Object.entries(TIMEOUTS).map(([name, value]) => `ALTER DATABASE ${database} SET ${name} = ${value};`).join('\n    ')}
    COMMENT ON DATABASE ${database} IS '${marker}';`);
}

async function up(mission) {
  const gitDirectory = realpathSync.native(resolve(ROOT, git(['rev-parse', '--git-dir']).out));
  if (gitDirectory === commonDirectory()) throw new MissionError('Use a mission worktree, not the main checkout. See "create".');
  if (!git(['check-ignore', '-q', STATE_FILE]).ok) throw new MissionError('.mission/ is not ignored by Git.');
  assertLocalDocker();
  const state = await withLock(async () => {
    let current = readState(mission);
    if (!current) {
      const { project } = describeMission({ mission, nonce: '', portBlock: 0 });
      if (Object.values(findResources(project)).some((items) => items.length)) {
        throw new MissionError(`Docker already has resources for ${project}, but this worktree did not create them. Nothing was changed.`);
      }
      const secret = () => randomBytes(24).toString('hex');
      current = {
        mission, worktree: ROOT, portBlock: await choosePortBlock(mission),
        nonce: secret(), password: secret(), adminPassword: secret(),
      };
      mkdirSync(dirname(STATE_FILE), { recursive: true });
      // "wx" never overwrites an existing state.
      writeFileSync(STATE_FILE, `${JSON.stringify(current, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    }
    const { project, ports } = describeMission(current);
    const exists = findResources(project).containers.length > 0;
    const running = exists && inspectContainer(current, { running: false }).State.Running;
    if (!running && !(await isPortFree(ports.database))) {
      throw new MissionError(`Port ${ports.database} is used by another process. Free it and repeat; the port is not changed automatically.`);
    }
    // --no-recreate: repeating "up" must never replace an existing container.
    if (!running) compose(current, ['up', '-d', '--no-recreate', '--wait', '--wait-timeout', '90']);
    configureDatabase(inspectContainer(current).Id, current);
    return current;
  });
  report(state);
}

function report(state) {
  const { project, database, role, ports } = describeMission(state);
  console.log([
    `Mission:   ${state.mission}`,
    `Worktree:  ${ROOT}`,
    `Branch:    ${git(['branch', '--show-current']).out || '(detached)'}`,
    `Project:   ${project}`,
    `Database:  ${database} as ${role} on 127.0.0.1:${ports.database}`,
    `Reserved:  api ${ports.api}, web ${ports.web}`,
  ].join('\n'));
}

async function migrate(mission) {
  const { state, url } = await verifyMissionDatabase(mission);
  const { resolveBinary } = createRequire(join(BACKEND, 'package.json'))('dbmate');
  const nullDevice = process.platform === 'win32' ? 'NUL' : '/dev/null';
  const result = spawnSync(resolveBinary(), ['--env', 'DATABASE_URL', '--env-file', nullDevice, 'migrate'], {
    cwd: BACKEND,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...systemEnvironment(), DATABASE_URL: url, DBMATE_MIGRATIONS_DIR: './migrations',
      DBMATE_NO_DUMP_SCHEMA: 'true', DBMATE_STRICT: 'true', DBMATE_MIGRATION_LOCK: 'true',
    },
  });
  process.stdout.write(redact(result.stdout ?? '', state));
  if (result.error || result.status !== 0) {
    console.error(redact(result.stderr ?? '', state));
    throw new MissionError('dbmate failed on the mission database.');
  }
  console.log('Migrations are up to date.');
}

function e2e(mission, filters) {
  if (filters.some((filter) => filter.startsWith('-'))) throw new MissionError('e2e accepts only test file filters.');
  const vitest = join(BACKEND, 'node_modules', 'vitest', 'vitest.mjs');
  if (!existsSync(vitest)) throw new MissionError('Backend dependencies are missing. Run "npm ci" in src/backend.');
  // The Vitest configuration verifies the mission database before any test is loaded.
  const result = spawnSync(process.execPath, [vitest, 'run', '--config', './vitest.config.e2e-mission.mjs', ...filters], {
    cwd: BACKEND, stdio: 'inherit', windowsHide: true, env: { ...systemEnvironment(), TREVVOS_MISSION: mission },
  });
  if (result.status !== 0) process.exitCode = result.status || 1;
}

function requireState(mission) {
  const state = readState(mission);
  if (!state) throw new MissionError('This worktree has no mission environment. Run "up" first.');
  return state;
}

function stop(mission) {
  const state = requireState(mission);
  assertLocalDocker();
  inspectContainer(state, { running: false });
  compose(state, ['stop']);
  console.log('Stopped. Data was kept; run "up" to start again.');
}

function cleanup(mission) {
  const state = requireState(mission);
  assertLocalDocker();
  const { volume, network } = describeMission(state);
  const { Id } = inspectContainer(state, { running: false });
  console.log(`Nothing was removed. After human approval, these commands permanently delete this mission's data:
  docker rm --force ${Id.slice(0, 12)}
  docker volume rm ${volume}
  docker network rm ${network}
Then delete ${STATE_FILE}`);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true, options: { branch: { type: 'string' }, base: { type: 'string' } },
  });
  const [command, name, ...rest] = positionals;
  const commands = {
    create: (mission) => create(mission, values),
    up,
    status: async (mission) => {
      report((await verifyMissionDatabase(mission)).state);
      console.log('Verified: container, identity, role and ADR 0010 timeouts.');
    },
    migrate,
    e2e: (mission) => e2e(mission, rest),
    stop,
    cleanup,
  };
  const known = Object.hasOwn(commands, command ?? '');
  if (!known || (rest.length && command !== 'e2e') || (command !== 'create' && Object.keys(values).length)) {
    throw new MissionError(USAGE);
  }
  await commands[command](parseMission(name));
}

try {
  await main();
} catch (error) {
  // Unknown errors may carry connection details, so only their type is shown.
  const safe = error instanceof MissionError || error.code?.startsWith?.('ERR_PARSE_ARGS');
  console.error(safe ? error.message : `Unexpected ${error.name}. Details were suppressed to protect credentials.`);
  process.exitCode = 1;
}
