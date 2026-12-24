#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { detect } from '../lib/detect.mjs';
import { Changes } from '../lib/files.mjs';
import { RUN, doctor, init, remove, version } from '../lib/install.mjs';
import { setUpKnowledgeBase } from '../lib/kb-setup.mjs';
import { kbFolder, main as kbTool } from '../tools/kb.mjs';

const HELP = `AI Engineering Harness ${version}

  ${RUN} <command>

Commands
  init      add the skills, the guard and AGENTS.md to this repository
            (run it again to update: files you have edited are left alone)
  kb        set up a knowledge base in docs/kb (optional)
  kb check  find broken links, lost pages and pages whose code has changed
  kb mark   record that a page was compared with its sources
  doctor    show what is installed, and test the guard
  remove    take the harness out again (the knowledge base stays)

Options
  --dir <path>    the repository to work on (default: the one you are in)
  --path <path>   where "kb" puts the knowledge base (default: docs/kb)
  --dry-run       show what would change and write nothing
  --force         put back harness files that were edited or deleted
  --version, --help`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function repository(dir) {
  const start = resolve(dir ?? '.');
  if (!existsSync(start)) fail(`There is no folder ${start}.`);
  const top = spawnSync('git', ['-C', start, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (top.error) fail('Git is needed and was not found.');
  if (top.status !== 0) fail(`${start} is not a git repository. Run "git init" there first, so that you can see and undo what is added.`);
  const root = realpathSync(dir ? start : top.stdout.trim());
  if (root === realpathSync(homedir()) || root === dirname(root)) fail(`${root} is not a project folder, so nothing was added.`);
  return root;
}

const short = (path) => (path.startsWith(homedir() + sep) ? `~${path.slice(homedir().length)}` : path);

function show(changes, title, dryRun) {
  console.log(dryRun ? `${title} (dry run: nothing was written)\n` : `${title}\n`);
  const groups = new Map();
  for (const { path, group, outcome } of changes.done) {
    if (outcome === 'kept') continue;
    const name = group === 'skills' ? path.split('/')[2] : group === 'reviewers' ? path.split('/').pop().replace(/\.\w+$/, '') : path;
    if (!groups.has(group)) groups.set(group, new Map());
    const names = groups.get(group);
    if (!names.has(name) || names.get(name) === 'same') names.set(name, outcome);
  }
  for (const [group, names] of groups) {
    const byOutcome = new Map();
    for (const [name, outcome] of names) byOutcome.set(outcome, [...(byOutcome.get(outcome) ?? []), name]);
    for (const [outcome, list] of byOutcome) console.log(`  ${group.padEnd(14)}${`${list.length} ${outcome === 'same' ? 'unchanged' : outcome}`.padEnd(14)}${list.join(', ')}`);
  }
  const kept = changes.done.filter((change) => change.outcome === 'kept');
  if (kept.length) console.log(`\nLeft alone\n${kept.map(({ path, why }) => `  ${path}: ${why}`).join('\n')}`);
}

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { dir: { type: 'string' }, path: { type: 'string' }, 'dry-run': { type: 'boolean' }, force: { type: 'boolean' }, strict: { type: 'boolean' }, all: { type: 'boolean' }, version: { type: 'boolean', short: 'v' }, help: { type: 'boolean', short: 'h' } },
});
const [command, action, ...rest] = positionals;
const finish = (changes, title) => {
  show(changes, title, options['dry-run']);
  if (!options['dry-run']) changes.apply();
};

if (options.version) console.log(version);
else if (options.help || !command) console.log(HELP);
else if (command === 'init') {
  const changes = new Changes(repository(options.dir), { force: options.force });
  init(changes, detect(changes.root));
  finish(changes, `Harness ${version} in ${short(changes.root)}`);
  console.log(`
Next
  1. Read AGENTS.md and correct the commands if one is wrong.
  2. Commit the new files, so your team gets them too.
  3. Using Codex? Open it here once and run /hooks, to trust the guard.

Then ask your agent for work as usual. It picks the skill, or you name one:
  /plan-change in Claude Code, $plan-change in Codex

Want a knowledge base as well?  ${RUN} kb`);
} else if (command === 'kb' && !action) {
  const changes = new Changes(repository(options.dir), { force: options.force });
  const kb = (options.path ?? kbFolder(changes.root)).replace(/\\/g, '/').replace(/^\.\/|\/+$/g, '');
  if (!kb || kb.startsWith('/') || kb.split('/').includes('..')) fail('--path must be a folder inside the repository.');
  const pages = setUpKnowledgeBase(changes, detect(changes.root), kb);
  finish(changes, `Knowledge base in ${short(changes.root)}/${kb}`);
  const open = [...pages.values()].reduce((sum, { text }) => sum + (text.match(/TODO\(kb\)/g)?.length ?? 0), 0);
  console.log(`
The pages hold what your files already show. ${open} questions are left, marked TODO(kb).

Next, tell your agent:
  Use the knowledge-base skill to fill in ${kb}.

It answers what it can from the code and asks you the rest.`);
} else if (command === 'kb') {
  try {
    process.exitCode = kbTool(repository(options.dir), [action, ...rest, ...(options.strict ? ['--strict'] : []), ...(options.all ? ['--all'] : [])]);
  } catch (error) {
    fail(`${error.message[0].toUpperCase()}${error.message.slice(1)}.`);
  }
} else if (command === 'doctor') {
  const root = repository(options.dir);
  const lines = doctor(new Changes(root));
  console.log(`${short(root)}\n\n${lines.map(({ state, text }) => `  ${state.padEnd(6)}${text}`).join('\n')}`);
  process.exitCode = lines.some(({ state }) => state === 'fail') ? 1 : 0;
} else if (command === 'remove') {
  const changes = new Changes(repository(options.dir));
  const { kb } = changes.manifest;
  remove(changes);
  finish(changes, `Removed the harness from ${short(changes.root)}`);
  if (kb) console.log(`\n${kb} was left in place: it is yours.`);
} else fail(`There is no command "${command}".\n\n${HELP}`);
