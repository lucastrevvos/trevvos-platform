// Offline tests: no Docker and no database. Run with: node --test scripts/mission-env/mission-env.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  MissionError, PORTS, ROOT, TIMEOUTS, assertContainer, assertDatabase, databaseUrl, describeMission,
  parseMission, systemEnvironment, validateState,
} from './guard.mjs';

const state = Object.freeze({
  mission: 'trevvos-test-001', worktree: ROOT, portBlock: 21040,
  nonce: '1'.repeat(48), password: '2'.repeat(48), adminPassword: '3'.repeat(48),
});
const options = { mission: 'TREVVOS-TEST-001' };
const names = describeMission(state);

function rejects(action, pattern) {
  assert.throws(action, (error) => {
    assert.ok(error instanceof MissionError);
    assert.match(error.message, pattern);
    for (const secret of [state.nonce, state.password, state.adminPassword]) assert.ok(!error.message.includes(secret));
    return true;
  });
}

test('normalizes mission identifiers and keeps PostgreSQL names within 63 characters', () => {
  assert.equal(parseMission('TREVVOS-AGENTS-003'), 'trevvos-agents-003');
  assert.ok(describeMission({ ...state, mission: 'a'.repeat(40) }).role.length <= 63);
});

for (const value of [undefined, '', 'ab', 'a'.repeat(41), 'a--b', '-abc', 'abc-', 'a_b', 'a b', '../abc', "a';drop", 'a$(x)', 'abc\n']) {
  test(`rejects the mission identifier ${JSON.stringify(value)}`, () => rejects(() => parseMission(value), /Mission must have/));
}

test('accepts a valid state and builds a loopback URL', () => {
  assert.equal(validateState({ ...state }, options).mission, state.mission);
  const url = new URL(databaseUrl(state));
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '21040');
  assert.equal(url.pathname, '/trevvos_mission_trevvos_test_001');
  assert.equal(url.username, 'trevvos_mission_trevvos_test_001_owner');
  assert.equal(url.search, '?sslmode=disable');
});

for (const [name, change, pattern] of [
  ['another mission', { mission: 'trevvos-test-002' }, /another mission/],
  ['another worktree', { worktree: '/elsewhere' }, /another worktree/],
  ['an injected host', { host: 'ep-x.neon.tech' }, /unexpected or missing/],
  ['an injected URL', { url: 'postgresql://x@example.com/db' }, /unexpected or missing/],
  ['a password with URL syntax', { password: '@example.com/db?host=example.com#' }, /malformed password/],
  ['a missing nonce', { nonce: '' }, /malformed nonce/],
  ['the default PostgreSQL port', { portBlock: 5432 }, /port outside/],
  ['a port as text', { portBlock: '21040' }, /port outside/],
  ['a misaligned port', { portBlock: 21041 }, /port outside/],
  ['a port after the range', { portBlock: PORTS.first + PORTS.blocks * PORTS.size }, /port outside/],
]) {
  test(`rejects a state with ${name}`, () => rejects(() => validateState({ ...state, ...change }, options), pattern));
}

for (const value of [null, [], 'text', {}]) {
  test(`rejects the state ${JSON.stringify(value)}`, () => rejects(() => validateState(value, options), /state is invalid/));
}

const binding = { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '21040' }] };
const container = (change = () => {}) => {
  const info = {
    Config: {
      Image: 'postgres:17',
      Labels: {
        'com.docker.compose.project': names.project,
        'com.trevvos.mission': state.mission,
        'com.trevvos.nonce': state.nonce,
      },
    },
    HostConfig: { PortBindings: structuredClone(binding) },
    NetworkSettings: { Ports: structuredClone(binding) },
    Mounts: [{ Type: 'volume', Name: names.volume }],
    State: { Running: true },
  };
  change(info);
  return info;
};

test('accepts the mission container', () => assertContainer(container(), state));
test('accepts a stopped container only when allowed', () => {
  const stopped = container((info) => { info.State.Running = false; info.NetworkSettings.Ports = {}; });
  assertContainer(stopped, state, { running: false });
  rejects(() => assertContainer(stopped, state), /not running/);
});

for (const [name, change, pattern] of [
  ['another project', (info) => { info.Config.Labels['com.docker.compose.project'] = 'other'; }, /project/],
  ['another nonce', (info) => { info.Config.Labels['com.trevvos.nonce'] = '9'.repeat(48); }, /identity/],
  ['another image', (info) => { info.Config.Image = 'postgres:16'; }, /image/],
  ['a public port', (info) => { info.HostConfig.PortBindings['5432/tcp'][0].HostIp = '0.0.0.0'; }, /port binding/],
  ['another port', (info) => { info.HostConfig.PortBindings['5432/tcp'][0].HostPort = '5432'; }, /port binding/],
  ['an extra binding', (info) => { info.HostConfig.PortBindings['80/tcp'] = [{ HostIp: '', HostPort: '80' }]; }, /port binding/],
  ['another published port', (info) => { info.NetworkSettings.Ports = {}; }, /published port/],
  ['another volume', (info) => { info.Mounts[0].Name = 'shared'; }, /volume/],
  ['a host folder', (info) => { info.Mounts[0].Type = 'bind'; }, /volume/],
]) {
  test(`rejects a container with ${name}`, () => rejects(() => assertContainer(container(change), state), pattern));
}

const row = {
  database: names.database, role: names.role, marker: names.marker, superuser: false, version: '170006',
  ...Object.fromEntries(Object.entries(TIMEOUTS).map(([name, value]) => [name, String(value)])),
};

test('accepts the mission database', () => assertDatabase(row, state));

for (const [name, change, pattern] of [
  ['another database', { database: 'kmone' }, /not the mission database/],
  ['another role', { role: 'postgres' }, /not the mission database/],
  ['a superuser', { superuser: true }, /not the mission database/],
  ['no marker', { marker: null }, /not the mission database/],
  ['PostgreSQL 16', { version: '160004' }, /not the mission database/],
  ['no statement timeout', { statement_timeout: '0' }, /statement_timeout/],
  ['another lock timeout', { lock_timeout: '6000' }, /lock_timeout/],
  ['no idle timeout', { idle_in_transaction_session_timeout: '0' }, /idle_in_transaction/],
]) {
  test(`rejects a database with ${name}`, () => rejects(() => assertDatabase({ ...row, ...change }, state), pattern));
}

test('passes only system variables to child processes', () => {
  const result = systemEnvironment({
    Path: '/bin', TEMP: '/tmp', DATABASE_URL: 'x', TEST_DATABASE_URL: 'x', PGOPTIONS: 'x', DOCKER_HOST: 'tcp://x',
    OPENAI_API_KEY: 'x', NODE_OPTIONS: 'x', COMPOSE_FILE: 'x',
  });
  assert.deepEqual(result, { Path: '/bin', TEMP: '/tmp' });
});

const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts/mission-env/cli.mjs'), ...args], { encoding: 'utf8' });

for (const [name, args, pattern] of [
  ['no command', [], /Usage/],
  ['an unknown command', ['destroy', 'trevvos-test-001'], /Usage/],
  ['an inherited property as command', ['constructor', 'trevvos-test-001'], /Usage/],
  ['a URL argument', ['migrate', 'trevvos-test-001', 'postgresql://example.com/db'], /Usage/],
  ['an unknown option', ['migrate', 'trevvos-test-001', '--url=x'], /Unknown option/],
  ['a missing mission', ['migrate'], /Mission must have/],
  ['a branch that looks like an option', ['create', 'trevvos-test-001', '--branch=-f'], /valid --branch/],
  ['options for the test runner', ['e2e', 'trevvos-test-001', '--', '--config=x'], /only test file filters/],
]) {
  test(`the command rejects ${name}`, () => {
    const result = cli(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, pattern);
  });
}
