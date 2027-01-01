// Run with: node --test scripts/check-speckit-skills.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SKILLS, checkSkills } from './check-speckit-skills.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const script = join(repo, 'scripts/check-speckit-skills.mjs');

// Each case changes a disposable copy, never the repository.
function withCopy(t, change) {
  const root = mkdtempSync(join(tmpdir(), 'speckit-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of ['.specify', '.agents/skills', '.claude/skills', 'AGENTS.md', 'CLAUDE.md']) {
    cpSync(join(repo, path), join(root, path), { recursive: true });
  }
  const edit = (path, replace) => {
    const before = readFileSync(join(root, path), 'utf8');
    const after = replace(before);
    assert.notEqual(after, before, 'the test must change the file');
    writeFileSync(join(root, path), after);
    return after;
  };
  change({ root, edit });
  return checkSkills(root).errors.join('\n');
}

const claudePlan = '.claude/skills/speckit-plan/SKILL.md';
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

test('the repository has ten skills in sync for both agents', () => {
  assert.equal(SKILLS.length, 10);
  assert.deepEqual(checkSkills(repo).errors, []);
});

test('accepts CRLF checkouts', (t) => {
  assert.equal(withCopy(t, ({ edit }) => edit(claudePlan, (text) => text.replace(/\r?\n/g, '\r\n'))), '');
});

for (const dir of ['.agents/skills', '.claude/skills']) {
  test(`detects a missing skill in ${dir}`, (t) => {
    const errors = withCopy(t, ({ root }) => rmSync(join(root, dir, 'speckit-tasks'), { recursive: true }));
    assert.ok(errors.includes(`${dir}/speckit-tasks/SKILL.md: missing`));
  });

  test(`detects an extra file inside a skill in ${dir}`, (t) => {
    const errors = withCopy(t, ({ root }) => writeFileSync(join(root, dir, 'speckit-plan/extra.sh'), 'x\n'));
    assert.equal(errors, `${dir}/speckit-plan/extra.sh: unexpected file`);
  });
}

test('detects a locally edited skill', (t) => {
  const errors = withCopy(t, ({ edit }) => edit('.agents/skills/speckit-plan/SKILL.md', (text) => `${text}\nextra\n`));
  assert.match(errors, /\.agents\/skills\/speckit-plan\/SKILL\.md: differs from the official/);
});

test('detects divergence between agents even when the manifest was updated', (t) => {
  const errors = withCopy(t, ({ root, edit }) => {
    const text = edit(claudePlan, (old) => `${old}\nextra\n`);
    edit('.specify/integrations/claude.manifest.json', (json) => {
      const manifest = JSON.parse(json);
      manifest.files[claudePlan] = sha256(text.replace(/\r\n/g, '\n'));
      return JSON.stringify(manifest);
    });
  });
  assert.match(errors, /^speckit-plan: Codex and Claude Code instructions differ/);
});

test('detects an unexpected skill', (t) => {
  const errors = withCopy(t, ({ root }) => mkdirSync(join(root, '.claude/skills/speckit-other')));
  assert.match(errors, /speckit-other: unexpected skill/);
});

for (const [file, key] of [
  ['.specify/integrations/codex.manifest.json', 'version'],
  ['.specify/integrations/claude.manifest.json', 'version'],
  ['.specify/integrations/speckit.manifest.json', 'version'],
  ['.specify/init-options.json', 'speckit_version'],
]) {
  test(`detects a different version in ${file}`, (t) => {
    const errors = withCopy(t, ({ edit }) => edit(file, (json) => JSON.stringify({ ...JSON.parse(json), [key]: '9.9.9' })));
    assert.ok(errors.includes(`${file}: version 9.9.9, expected `));
  });
}

test('detects a removed integration', (t) => {
  const errors = withCopy(t, ({ edit }) => edit('.specify/integration.json', (json) => {
    const state = JSON.parse(json);
    state.installed_integrations = ['codex'];
    return JSON.stringify(state);
  }));
  assert.match(errors, /claude: integration is not installed/);
});

test('detects an edited shared template', (t) => {
  const errors = withCopy(t, ({ edit }) => edit('.specify/templates/spec-template.md', (text) => `${text}\nextra\n`));
  assert.match(errors, /spec-template\.md: differs/);
});

test('the command exits with 0 when in sync and 1 otherwise', () => {
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
  assert.equal(run().status, 0);
  const failed = run('--root', join(tmpdir(), 'speckit-check-does-not-exist'));
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /^FAIL /);
});
