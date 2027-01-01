// Offline tests: no Docker and no database. Run with: node --test scripts/mission-env/mission-env.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  MissionError, PORTS, ROOT, TIMEOUTS, assertCleanEnvironment, assertDatabase, databaseUrl, describeMission,
  parseDockerHost, parseMission, systemEnvironment, validateState,
} from './guard.mjs';
import { assertContainer, assertNetwork, assertNoCollision, assertVolume, ownedResources, provision } from './resources.mjs';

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
    Id: 'c1',
    Name: `/${names.container}`,
    Config: {
      Image: 'postgres:17',
      Labels: {
        'com.docker.compose.project': names.project,
        'com.trevvos.mission': state.mission,
        'com.trevvos.nonce': state.nonce,
      },
    },
    HostConfig: { PortBindings: structuredClone(binding) },
    NetworkSettings: { Ports: structuredClone(binding), Networks: { [names.network]: { NetworkID: 'n1' } } },
    Mounts: [{ Type: 'volume', Name: names.volume, Destination: '/var/lib/postgresql/data' }],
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
  ['another name', (info) => { info.Name = '/other'; }, /name/],
  ['no labels', (info) => { info.Config.Labels = null; }, /project/],
  ['another network', (info) => { info.NetworkSettings.Networks = { bridge: {} }; }, /network/],
  ['an extra network', (info) => { info.NetworkSettings.Networks.bridge = {}; }, /network/],
  ['another mount point', (info) => { info.Mounts[0].Destination = '/other'; }, /volume/],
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

const ownLabels = { 'com.trevvos.mission': state.mission, 'com.trevvos.nonce': state.nonce };
const volume = (change = {}) => ({ Name: names.volume, Driver: 'local', Options: null, Labels: { ...ownLabels }, ...change });
const network = (change = {}) => ({
  Id: 'n1', Name: names.network, Driver: 'bridge', Scope: 'local', Labels: { ...ownLabels }, ...change,
});
const composeLabels = { 'com.docker.compose.project': 'other-project', 'com.docker.compose.volume': 'pgdata' };
// Every way in which a resource can have the right name and the wrong owner.
const foreignLabels = [
  ['no labels', null],
  ['the labels of another project', composeLabels],
  ['only the expected Compose project', { 'com.docker.compose.project': names.project }],
  ['the mission label without a nonce', { 'com.trevvos.mission': state.mission }],
  ['another nonce', { ...ownLabels, 'com.trevvos.nonce': '9'.repeat(48) }],
  ['another mission', { ...ownLabels, 'com.trevvos.mission': 'trevvos-test-002' }],
];

test('accepts the mission volume and network', () => {
  assertVolume(volume(), state);
  assertNetwork(network(), state);
});

for (const [name, Labels] of foreignLabels) {
  test(`rejects a volume or network with ${name}`, () => {
    rejects(() => assertVolume(volume({ Labels }), state), /volume does not match.*identity/);
    rejects(() => assertNetwork(network({ Labels }), state), /network does not match.*identity/);
  });
}

test('rejects a volume that points outside Docker and a network that is not a local bridge', () => {
  rejects(() => assertVolume(volume({ Options: { type: 'none', device: '/data', o: 'bind' } }), state), /driver/);
  rejects(() => assertVolume(volume({ Driver: 'nfs' }), state), /driver/);
  rejects(() => assertNetwork(network({ Driver: 'overlay' }), state), /driver/);
});

// A small Docker that stores resources and records every command that changes something.
function fakeDocker({ containers = [], volumes = [], networks = [], beforeCreate = () => {} } = {}) {
  const store = { container: containers, volume: volumes, network: networks };
  const changes = [];
  const answer = (value) => ({ status: 0, stdout: value });
  const row = (id, name, labels) =>
    [id, name, labels?.['com.trevvos.mission'] ?? '', labels?.['com.docker.compose.project'] ?? ''].join('\t');
  const run = (args) => {
    const [kind, action] = args;
    if (kind === 'ps') return answer(store.container.map((item) => row(item.Id, item.Name.slice(1), item.Config.Labels)).join('\n'));
    if (action === 'ls') return answer(store[kind].map((item) => row(item.Id ?? item.Name, item.Name, item.Labels)).join('\n'));
    if (action === 'inspect') return answer(JSON.stringify(store[kind].filter((item) => (item.Id ?? item.Name) === args.at(-1))));
    assert.equal(action, 'create');
    beforeCreate(kind, store);
    changes.push(`${kind} create`);
    const exists = store[kind].some((item) => item.Name === args.at(-1));
    // Like Docker: an existing volume is returned as it is, and an existing network is an error.
    if (exists) return { status: kind === 'volume' ? 0 : 1, stdout: '' };
    store[kind].push(kind === 'volume' ? volume() : network());
    return answer('');
  };
  const compose = ([action]) => {
    changes.push(`compose ${action}`);
    if (action === 'create') {
      store.container.push(container((info) => { info.State.Running = false; info.NetworkSettings.Ports = {}; }));
    } else {
      store.container[0] = container();
    }
  };
  return { run, compose, changes, store };
}

test('provisions a new mission and checks it before PostgreSQL starts', () => {
  const docker = fakeDocker({ volumes: [volume({ Name: 'unrelated', Labels: null })] });
  assertNoCollision(state.mission, docker.run);
  assert.equal(provision(state, docker.run, docker.compose).State.Running, true);
  assert.deepEqual(docker.changes, ['volume create', 'network create', 'compose create', 'compose up']);
});

test('reuses the resources of the same mission without changing them', () => {
  const docker = fakeDocker({ containers: [container()], volumes: [volume()], networks: [network()] });
  provision(state, docker.run, docker.compose);
  assert.deepEqual(docker.changes, []);
});

test('completes an interrupted setup that only created its own volume', () => {
  const docker = fakeDocker({ volumes: [volume()] });
  provision(state, docker.run, docker.compose);
  assert.deepEqual(docker.changes, ['network create', 'compose create', 'compose up']);
});

for (const [name, labels] of foreignLabels) {
  const foreign = {
    volume: { volumes: [volume({ Labels: labels })] },
    network: { networks: [network({ Labels: labels })] },
    container: {
      volumes: [volume()], networks: [network()],
      containers: [container((info) => { info.Config.Labels = labels; })],
    },
  };
  for (const [kind, resources] of Object.entries(foreign)) {
    test(`refuses a ${kind} with the mission name and ${name}, before any change`, () => {
      const docker = fakeDocker(resources);
      const before = structuredClone(docker.store);
      rejects(() => assertNoCollision(state.mission, docker.run), /did not create/);
      rejects(() => provision(state, docker.run, docker.compose), new RegExp(`${kind} does not match`));
      assert.deepEqual(docker.changes, []);
      assert.deepEqual(docker.store, before);
    });
  }
}

for (const kind of ['volume', 'network']) {
  test(`refuses a foreign ${kind} created during setup, before the container exists`, () => {
    const make = kind === 'volume' ? volume : network;
    const docker = fakeDocker({
      beforeCreate: (creating, store) => { if (creating === kind) store[kind].push(make({ Labels: composeLabels })); },
    });
    assert.throws(() => provision(state, docker.run, docker.compose), MissionError);
    assert.ok(!docker.changes.some((change) => change.startsWith('compose')));
  });
}

test('refuses a resource that claims the mission under another name', () => {
  const docker = fakeDocker({ volumes: [volume({ Name: 'other' })] });
  rejects(() => assertNoCollision(state.mission, docker.run), /did not create/);
  rejects(() => ownedResources(state, docker.run), /volume does not match.*name/);
});

test('refuses a running container attached to a replaced network', () => {
  const docker = fakeDocker({ containers: [container()], volumes: [volume()], networks: [network({ Id: 'n2' })] });
  rejects(() => ownedResources(state, docker.run, { running: true }), /container does not match.*network/);
});

test('stops when Docker does not answer', () => {
  rejects(() => assertNoCollision(state.mission, () => ({ status: 1, stdout: '' })), /did not answer/);
});

for (const host of ['tcp://example.com:2375', 'ssh://user@example.com', 'https://example.com', '', 'npipe:///x\ntcp://y']) {
  test(`rejects the Docker endpoint ${JSON.stringify(host)}`, () => {
    rejects(() => parseDockerHost({ status: 0, stdout: host }), /not local/);
  });
}

test('accepts local Docker endpoints', () => {
  for (const host of ['npipe:////./pipe/docker_engine', 'unix:///var/run/docker.sock']) {
    assert.equal(parseDockerHost({ status: 0, stdout: `${host}\n` }), host);
  }
});

const row = {
  database: names.database, role: names.role, marker: names.marker, superuser: false, version: '170006',
  ...Object.fromEntries(Object.entries(TIMEOUTS).flatMap(([name, value]) => [[name, String(value)], [`${name}_source`, 'database']])),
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
  // PGOPTIONS makes the value look right, but PostgreSQL reports "client" as its source.
  ['a limit set only for the session', { statement_timeout_source: 'client' }, /statement_timeout/],
  ['a limit set by the role', { lock_timeout_source: 'user' }, /lock_timeout/],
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

for (const name of ['PGOPTIONS', 'pgoptions', 'PGHOST', 'PGSSLMODE', 'NODE_PG_FORCE_NATIVE']) {
  test(`rejects ${name} in the environment without showing its value`, () => {
    rejects(() => assertCleanEnvironment({ PATH: '/bin', [name]: state.password }), new RegExp(name));
  });
}

test('accepts an environment without PostgreSQL variables', () => assertCleanEnvironment({ PATH: '/bin', PAGER: 'x', DATABASE_URL: 'x' }));

const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'scripts/mission-env/cli.mjs'), ...args], { encoding: 'utf8' });

for (const command of ['status', 'migrate']) {
  test(`${command} rejects PGOPTIONS before reading any state`, () => {
    const result = spawnSync(process.execPath, [join(ROOT, 'scripts/mission-env/cli.mjs'), command, 'trevvos-test-001'], {
      encoding: 'utf8', env: { ...process.env, PGOPTIONS: '-c statement_timeout=15000' },
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Remove PostgreSQL variables from the environment: PGOPTIONS/);
  });
}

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
