#!/usr/bin/env node
// Checks that the Spec Kit skills for Codex and Claude Code are complete, unmodified and equivalent.
// Read-only, offline, no dependencies. Usage: node scripts/check-speckit-skills.mjs [--root <dir>]
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Update this list on purpose when a Spec Kit upgrade adds or removes a skill.
export const SKILLS = [
  'analyze', 'checklist', 'clarify', 'constitution', 'converge',
  'implement', 'plan', 'specify', 'tasks', 'taskstoissues',
].map((name) => `speckit-${name}`);

export const AGENTS = {
  codex: { dir: '.agents/skills' },
  claude: { dir: '.claude/skills' },
};

// Frontmatter that the official Claude Code integration adds and Codex does not use.
const CLAUDE_ONLY_KEYS = /^(argument-hint|user-invocable|disable-model-invocation):/;

const readText = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

function splitSkill(text) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  return match && { frontmatter: match[1].split('\n'), body: match[2] };
}

// Reduces an agent variant to agent-neutral text, so only real differences remain.
function canonical(agent, text) {
  const skill = splitSkill(text);
  if (!skill) return null;
  const frontmatter = agent === 'claude'
    ? skill.frontmatter.filter((line) => !CLAUDE_ONLY_KEYS.test(line))
    : skill.frontmatter;
  const invocation = agent === 'claude'
    ? /(?<![\w./-])\/(?=speckit-[a-z])/g
    : /\$(?=speckit-[a-z])/g;
  return [...frontmatter, '---', skill.body].join('\n').replace(invocation, '@');
}

export function checkSkills(root) {
  const errors = [];
  const at = (path) => join(root, path);
  const readJson = (path) => {
    try {
      return JSON.parse(readText(at(path)));
    } catch (error) {
      errors.push(`${path}: missing or invalid JSON (${error.code ?? error.name})`);
      return null;
    }
  };

  const state = readJson('.specify/integration.json');
  const version = state?.version;
  if (state) {
    for (const agent of Object.keys(AGENTS)) {
      if (!state.installed_integrations?.includes(agent)) errors.push(`${agent}: integration is not installed`);
    }
    const options = readJson('.specify/init-options.json');
    if (options && options.speckit_version !== version) {
      errors.push(`.specify/init-options.json: version ${options.speckit_version}, expected ${version}`);
    }
  }

  for (const name of [...Object.keys(AGENTS), 'speckit']) {
    const path = `.specify/integrations/${name}.manifest.json`;
    const manifest = readJson(path);
    if (!manifest) continue;
    if (state && manifest.version !== version) errors.push(`${path}: version ${manifest.version}, expected ${version}`);
    const files = manifest.files ?? {};
    for (const [file, hash] of Object.entries(files)) {
      if (!existsSync(at(file))) errors.push(`${file}: missing`);
      else if (sha256(readText(at(file))) !== hash) errors.push(`${file}: differs from the official version in the manifest`);
    }
    if (!AGENTS[name]) continue;
    const { dir } = AGENTS[name];
    const expected = new Set(SKILLS.map((skill) => `${dir}/${skill}/SKILL.md`));
    for (const file of expected) if (!(file in files)) errors.push(`${file}: not listed in ${path}`);
    for (const file of Object.keys(files)) if (!expected.has(file)) errors.push(`${file}: unexpected entry in ${path}`);
    const present = existsSync(at(dir)) ? readdirSync(at(dir)) : [];
    for (const entry of present) {
      if (!entry.startsWith('speckit-')) continue;
      if (!SKILLS.includes(entry)) {
        errors.push(`${dir}/${entry}: unexpected skill`);
        continue;
      }
      for (const file of readdirSync(at(`${dir}/${entry}`))) {
        if (file !== 'SKILL.md') errors.push(`${dir}/${entry}/${file}: unexpected file`);
      }
    }
  }

  for (const skill of SKILLS) {
    const variants = {};
    for (const [agent, { dir }] of Object.entries(AGENTS)) {
      const file = `${dir}/${skill}/SKILL.md`;
      if (!existsSync(at(file))) {
        errors.push(`${file}: missing`);
        continue;
      }
      const text = readText(at(file));
      variants[agent] = canonical(agent, text);
      if (variants[agent] === null) errors.push(`${file}: missing frontmatter`);
      else if (!splitSkill(text).frontmatter.some((line) => /^name:\s*"?([\w-]+)"?$/.exec(line)?.[1] === skill)) {
        errors.push(`${file}: frontmatter name is not ${skill}`);
      }
    }
    if (variants.codex && variants.claude && variants.codex !== variants.claude) {
      const codex = variants.codex.split('\n');
      const claude = variants.claude.split('\n');
      const line = codex.findIndex((text, index) => text !== claude[index]);
      errors.push(`${skill}: Codex and Claude Code instructions differ (normalized line ${(line < 0 ? codex.length : line) + 1})`);
    }
  }

  for (const file of ['.specify/memory/constitution.md', 'AGENTS.md', 'CLAUDE.md']) {
    if (!existsSync(at(file))) errors.push(`${file}: missing`);
  }
  return { version, errors: [...new Set(errors)] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--root');
  const root = index > 0 ? resolve(process.argv[index + 1] ?? '') : fileURLToPath(new URL('..', import.meta.url));
  const { version, errors } = checkSkills(root);
  for (const error of errors) console.error(`FAIL ${error}`);
  if (errors.length) {
    console.error(`${errors.length} problem(s). See docs/operations/spec-kit-integrations.md`);
    process.exitCode = 1;
  } else {
    console.log(`OK Spec Kit ${version}: ${SKILLS.length} skills in sync for ${Object.keys(AGENTS).join(' and ')}`);
  }
}
