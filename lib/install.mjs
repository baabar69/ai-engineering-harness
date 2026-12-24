// What "init", "doctor" and "remove" do.

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandTable } from './detect.mjs';

const HOME = fileURLToPath(new URL('..', import.meta.url));
const own = (path) => readFileSync(join(HOME, path), 'utf8').replace(/\r\n/g, '\n');

export const { version, homepage } = JSON.parse(own('package.json'));
export const RUN = 'npx github:baabar69/ai-engineering-harness';

// Claude Code reads .claude/skills. Codex, Copilot, Antigravity and others read .agents/skills.
const SKILL_FOLDERS = ['.claude/skills', '.agents/skills'];
export const KB_SKILL = 'knowledge-base';
export const skillNames = () => readdirSync(join(HOME, 'skills')).sort();
const agentNames = () => readdirSync(join(HOME, 'agents')).map((file) => file.replace(/\.md$/, '')).sort();

export function readFrontMatter(text) {
  const [, front, body] = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [null, '', text];
  const fields = Object.fromEntries(front.split('\n').filter(Boolean).map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 1).trim()]));
  return { ...fields, body: body.trim() };
}

// Codex keeps subagents as TOML, and names them with underscores in its own examples.
export function toCodexAgent(markdown) {
  const { name, description, body } = readFrontMatter(markdown);
  return `name = ${JSON.stringify(name.replaceAll('-', '_'))}\ndescription = ${JSON.stringify(description)}\ndeveloper_instructions = '''\n${body}\n'''\n`;
}

// ---------------------------------------------------------------- the guard's hooks

const HOOKS = {
  '.claude/settings.json': [
    { matcher: 'Bash|Read|Grep|Edit|Write|MultiEdit|NotebookEdit', hooks: [{ type: 'command', command: 'node "$CLAUDE_PROJECT_DIR/.harness/guard.mjs" claude', timeout: 20 }] },
  ],
  '.codex/hooks.json': ['Bash', 'apply_patch'].map((matcher) => (
    { matcher, hooks: [{ type: 'command', command: 'node "$(git rev-parse --show-toplevel)/.harness/guard.mjs" codex', timeout: 20 }] }
  )),
};

const isGuard = (hook) => String(hook.command ?? '').includes('/.harness/guard.mjs');

function withoutGuard(data) {
  const groups = data.hooks?.PreToolUse;
  if (!groups?.some((group) => group.hooks?.some(isGuard))) return data;
  const kept = groups
    .map((group) => (group.hooks?.some(isGuard) ? { ...group, hooks: group.hooks.filter((hook) => !isGuard(hook)) } : group))
    .filter((group) => group.hooks?.length !== 0);
  if (kept.length) data.hooks.PreToolUse = kept;
  else delete data.hooks.PreToolUse;
  if (!Object.keys(data.hooks).length) delete data.hooks;
  return data;
}

function withGuard(data, groups) {
  const rest = withoutGuard(data);
  return { ...rest, hooks: { ...rest.hooks, PreToolUse: [...(rest.hooks?.PreToolUse ?? []), ...groups] } };
}

// ---------------------------------------------------------------- what agents are told

const WHEN = {
  'plan-change': 'Decide what to build, or split up something large',
  'build-change': 'Write the code for a change',
  'fix-bug': 'Find out why something is broken, and fix it',
  'refactor-safely': 'Restructure code without changing what it does',
  'migrate-safely': 'Change a database, an API or a file format that is already in use',
  'upgrade-dependency': 'Add a library, or move one to a new version',
  'speed-up': 'Make something faster or cheaper to run',
  'review-change': 'Judge a pull request, a branch or uncommitted work',
  'ship-change': 'Commit, push or open a pull request',
};

export function instructions(detected) {
  const table = commandTable(detected);
  return `## Commands

${table || 'No build file was found when this was written. List the commands that install, run and test this project here.'}

## How to work here

1. Read the code around a change before writing any, and follow the patterns you find.
2. Do what was asked and no more. List other problems you notice instead of fixing them on the way.
3. A change is done when its checks have run and passed. Say which command you ran and what it showed.
4. Say what you did not check. Never present a guess as a fact.
5. Refer to a secret by its variable name. Never print or commit its value.
6. Get a yes before anything that is hard to undo or that other people will see: deleting data, force-pushing, merging, deploying, publishing, sending messages.

## Skills

| When the task is to | Use |
|---|---|
${Object.entries(WHEN).map(([skill, when]) => `| ${when} | \`${skill}\` |`).join('\n')}`;
}

// ---------------------------------------------------------------- init

export function addSkill(changes, name) {
  for (const folder of SKILL_FOLDERS) {
    for (const file of readdirSync(join(HOME, 'skills', name), { recursive: true })) {
      const path = file.replace(/\\/g, '/');
      if (/\.\w+$/.test(path)) changes.file(`${folder}/${name}/${path}`, own(`skills/${name}/${path}`), 'skills');
    }
  }
}

// AGENTS.md is the one set of instructions. CLAUDE.md only points to it.
export function addInstructions(changes, id, body, detected) {
  const opening = `# ${detected.name}\n\n${detected.description ? `${detected.description}\n\n` : ''}`;
  changes.section('AGENTS.md', id, body, 'instructions', { opening });

  const claude = changes.read('CLAUDE.md');
  const file = join(changes.root, 'CLAUDE.md');
  const agents = join(changes.root, 'AGENTS.md');
  const sameFile = existsSync(file) && existsSync(agents) && realpathSync(file) === realpathSync(agents);
  if (sameFile || (claude !== null && /^@(\.\/)?AGENTS\.md\s*$/m.test(claude) && !changes.manifest.sections['CLAUDE.md#import'])) return;
  changes.section('CLAUDE.md', 'import', '@AGENTS.md', 'instructions');
}

export function init(changes, detected) {
  for (const skill of skillNames().filter((name) => name !== KB_SKILL)) addSkill(changes, skill);
  for (const agent of agentNames()) {
    const text = own(`agents/${agent}.md`);
    changes.file(`.claude/agents/${agent}.md`, text, 'reviewers');
    changes.file(`.codex/agents/${agent}.toml`, toCodexAgent(text), 'reviewers');
  }
  changes.file('.harness/guard.mjs', own('tools/guard.mjs'), 'guard');
  for (const [path, groups] of Object.entries(HOOKS)) changes.json(path, (data) => withGuard(data, groups), 'guard');
  addInstructions(changes, 'main', instructions(detected), detected);
  changes.manifest.version = version;
}

export const ownTool = (name) => own(`tools/${name}`);

// ---------------------------------------------------------------- remove

export function remove(changes) {
  for (const path of Object.keys(changes.manifest.files)) changes.removeFile(path, 'files');
  for (const path of Object.keys(HOOKS)) if (changes.read(path) !== null) changes.json(path, withoutGuard, 'files');
  for (const key of Object.keys(changes.manifest.sections)) changes.removeSection(...key.split('#'), 'files');
  delete changes.manifest.kb;
}

// ---------------------------------------------------------------- doctor

export function doctor(changes) {
  const { root, manifest } = changes;
  const lines = [];
  const say = (state, text) => lines.push({ state, text });
  const files = Object.keys(manifest.files);
  const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : '');
  const ignored = (path) => spawnSync('git', ['check-ignore', '-q', path], { cwd: root }).status === 0;

  if (!files.length) {
    say('off', `the harness is not installed here: run ${RUN} init`);
    return lines;
  }
  say(manifest.version === version ? 'ok' : 'note', manifest.version === version ? `version ${version}` : `version ${manifest.version || 'unknown'} is installed and ${version} is available: run init again`);

  for (const [folder, reader] of [['.claude/skills', 'Claude Code'], ['.agents/skills', 'Codex, Copilot and others']]) {
    const names = new Set(files.filter((path) => path.startsWith(`${folder}/`) && read(path)).map((path) => path.split('/')[2]));
    say(names.size ? 'ok' : 'off', `${names.size} skills for ${reader} in ${folder}`);
  }

  if (read('.harness/guard.mjs')) {
    const call = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'cat .env' }, cwd: root });
    for (const [path, agent, name] of [['.claude/settings.json', 'claude', 'Claude Code'], ['.codex/hooks.json', 'codex', 'Codex']]) {
      if (!read(path).includes('.harness/guard.mjs')) say('off', `the guard is not connected to ${name}: run init again`);
      else {
        let output = '';
        try {
          output = execFileSync(process.execPath, [join(root, '.harness/guard.mjs'), agent], { input: call, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] });
        } catch { /* reported below */ }
        const works = output.includes('"deny"');
        say(works ? 'ok' : 'fail', works ? `the guard stops "cat .env" in ${name} (tested just now)` : `the guard did not stop "cat .env" in ${name}: run init --force`);
      }
    }
    if (read('.codex/hooks.json').includes('.harness/guard.mjs')) say('note', 'Codex runs project hooks only after you trust them: open Codex here and use /hooks');
    if (/"disableAllHooks"\s*:\s*true/.test(read('.claude/settings.json') + read('.claude/settings.local.json'))) say('fail', 'hooks are switched off in your Claude Code settings (disableAllHooks), so the guard never runs');
  } else say('off', 'the guard is missing: run init --force');

  for (const path of ['.claude/skills', '.claude/settings.json', '.agents/skills', '.harness/guard.mjs', 'AGENTS.md']) {
    if (existsSync(join(root, path)) && ignored(path)) say('note', `${path} is ignored by git, so your team will not get it`);
  }
  if (manifest.kb && existsSync(join(root, manifest.kb))) say('ok', `knowledge base in ${manifest.kb}: check it with node .harness/kb.mjs check`);
  else say('off', `no knowledge base (optional): run ${RUN} kb`);
  return lines;
}
