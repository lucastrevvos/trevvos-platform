// Docker resources of one mission. Names alone prove nothing: every resource must carry the mission nonce.
// Each function receives `run` (see `docker` in guard.mjs) so that the rules can be tested without Docker.
import { MissionError, describeMission } from './guard.mjs';

const MISSION_LABEL = 'com.trevvos.mission';
const NONCE_LABEL = 'com.trevvos.nonce';
const PROJECT_LABEL = 'com.docker.compose.project';

function query(run, args) {
  const result = run(args);
  if (result.status !== 0) throw new MissionError('Docker did not answer a read-only query.');
  return result.stdout;
}

const lines = (text) => text.split(/\r?\n/).filter(Boolean);

/**
 * Lists everything that has an expected name or claims to belong to the mission.
 * The exact name matters most: a resource of another project may have no mission or Compose label.
 */
export function listResources(mission, run) {
  const { project, container, volume, network } = describeMission({ mission, portBlock: 0 });
  const list = (args, name) => {
    const all = lines(query(run, args)).map((line) => line.split('\t'));
    return all
      .filter(([, itemName, owner, composeProject]) => itemName === name || owner === mission || composeProject === project)
      .map(([id, itemName]) => ({ id, name: itemName }));
  };
  const labels = `{{.Label "${MISSION_LABEL}"}}\t{{.Label "${PROJECT_LABEL}"}}`;
  return {
    container: list(['ps', '-a', '--no-trunc', '--format', `{{.ID}}\t{{.Names}}\t${labels}`], container),
    volume: list(['volume', 'ls', '--format', `{{.Name}}\t{{.Name}}\t${labels}`], volume),
    network: list(['network', 'ls', '--no-trunc', '--format', `{{.ID}}\t{{.Name}}\t${labels}`], network),
  };
}

function refuse(kind, reason) {
  throw new MissionError(`The ${kind} does not match this mission (${reason}). Nothing was changed in it.`);
}

const isOwned = (labels, state) => labels?.[MISSION_LABEL] === state.mission && labels[NONCE_LABEL] === state.nonce;

export function assertVolume(info, state) {
  if (info?.Name !== describeMission(state).volume) refuse('volume', 'name');
  if (!isOwned(info.Labels, state)) refuse('volume', 'identity');
  // Options of the local driver can point to a host folder or to a remote share.
  if (info.Driver !== 'local' || Object.keys(info.Options ?? {}).length) refuse('volume', 'driver');
}

export function assertNetwork(info, state) {
  if (info?.Name !== describeMission(state).network) refuse('network', 'name');
  if (!isOwned(info.Labels, state)) refuse('network', 'identity');
  if (info.Driver !== 'bridge' || info.Scope !== 'local') refuse('network', 'driver');
}

export function assertContainer(info, state, { running = true } = {}) {
  const expected = describeMission(state);
  const fail = (reason) => refuse('container', reason);
  if (info?.Name !== `/${expected.container}`) fail('name');
  const labels = info.Config?.Labels;
  if (labels?.[PROJECT_LABEL] !== expected.project) fail('project');
  if (!isOwned(labels, state)) fail('identity');
  if (info.Config.Image !== 'postgres:17') fail('image');
  const binding = JSON.stringify({ '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: String(expected.ports.database) }] });
  if (JSON.stringify(info.HostConfig?.PortBindings) !== binding) fail('port binding');
  const [mount, ...others] = info.Mounts ?? [];
  if (
    others.length || mount?.Type !== 'volume' || mount.Name !== expected.volume ||
    mount.Destination !== '/var/lib/postgresql/data'
  ) fail('volume');
  if (Object.keys(info.NetworkSettings?.Networks ?? {}).join() !== expected.network) fail('network');
  if (running) {
    if (!info.State?.Running) fail('not running');
    if (JSON.stringify(info.NetworkSettings.Ports) !== binding) fail('published port');
  }
}

/** Returns the resources that exist, all proven to belong to this mission, or throws. Read-only. */
export function ownedResources(state, run, { running = false } = {}) {
  const found = listResources(state.mission, run);
  const inspect = (kind, args) => {
    const [item, ...others] = found[kind];
    if (others.length) refuse(kind, 'more than one found');
    return item && JSON.parse(query(run, [...args, item.id]))[0];
  };
  // Storage first: nothing else matters if the data belongs to someone else.
  const volume = inspect('volume', ['volume', 'inspect']);
  if (volume) assertVolume(volume, state);
  const network = inspect('network', ['network', 'inspect']);
  if (network) assertNetwork(network, state);
  const container = inspect('container', ['container', 'inspect']);
  if (container) {
    if (!volume || !network) refuse('container', 'volume or network missing');
    assertContainer(container, state, { running });
    // A running container holds the network ID, which proves that the name was not reassigned.
    const attached = container.NetworkSettings.Networks[network.Name].NetworkID;
    if (running && attached !== network.Id) refuse('container', 'network');
  }
  return { container, volume, network };
}

/** The mission container, running and attached to proven resources. */
export function requireRunning(state, run) {
  const owned = ownedResources(state, run, { running: true });
  if (!owned.container) throw new MissionError('The mission has no container. Run "up" first.');
  return owned;
}

/** Before a mission has state, it can own nothing: any match is a collision. */
export function assertNoCollision(mission, run) {
  for (const [kind, items] of Object.entries(listResources(mission, run))) {
    if (items.length) {
      throw new MissionError(`Docker already has the ${kind} ${items[0].name}, which this worktree did not create. Nothing was changed.`);
    }
  }
}

/**
 * Creates what is missing and starts PostgreSQL only after every resource is proven.
 * `docker volume create` returns an existing volume without an error, so ownership is always
 * checked after creation. This also covers a resource created by someone else in the meantime.
 */
export function provision(state, run, compose) {
  const names = describeMission(state);
  const labels = ['--label', `${MISSION_LABEL}=${state.mission}`, '--label', `${NONCE_LABEL}=${state.nonce}`];
  const create = (kind, name) => {
    if (run([kind, 'create', ...labels, name]).status !== 0) throw new MissionError(`Could not create the ${kind} ${name}.`);
  };
  const before = ownedResources(state, run);
  if (!before.volume) create('volume', names.volume);
  if (!before.network) create('network', names.network);
  const ready = ownedResources(state, run);
  if (!ready.volume || !ready.network) throw new MissionError('The mission volume or network disappeared during setup.');
  if (!ready.container) {
    // "create" does not start the container, so the volume is not written before the next check.
    compose(['create', '--no-recreate']);
    if (!ownedResources(state, run).container) throw new MissionError('The mission container was not created.');
  }
  // --no-recreate: repeating "up" must never replace an existing container.
  if (!ready.container?.State.Running) compose(['up', '-d', '--no-recreate', '--wait', '--wait-timeout', '90']);
  return requireRunning(state, run).container;
}
