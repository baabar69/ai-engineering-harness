#!/usr/bin/env node
// Tells you when the knowledge base stops being true.
//
//   node .harness/kb.mjs check            broken links, lost pages, pages whose code has changed
//   node .harness/kb.mjs check --strict   the same, and exit 1 for changed or unfinished pages too
//   node .harness/kb.mjs mark <page>      record that you compared this page with its sources
//   node .harness/kb.mjs mark --all       the same for every page
//
// A page names the files it describes at its top. "mark" stores a fingerprint of them, and "check"
// compares it with the files as they are now. Fingerprints come from file contents, not commits,
// so a rebase or a squash merge does not disturb them.
//
//   ---
//   sources:
//     src/api/: 9f2c41d0a1b2
//     docker-compose.yml: 77ab01ce9911
//   ---

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TODO = /TODO\(kb\)/g;
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

function git(root, args, input) {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
}

const split = (text) => (text ?? '').split('\0').filter(Boolean);

// Every file git has or would add, with the hash git stores for it. The hash is null when the file
// has changed since. Read once, however many pages there are. Null when this is not a git repository.
export function readTree(root) {
  const listed = git(root, ['ls-files', '--stage', '-z']);
  if (listed === null) return null;
  const files = new Map(split(listed).map((entry) => {
    const tab = entry.indexOf('\t');
    return [entry.slice(tab + 1), entry.slice(0, tab).split(' ')[1]];
  }));
  for (const path of split(git(root, ['diff', '--name-only', '--relative', '--ignore-submodules=dirty', '-z']))) files.set(path, null);
  for (const path of split(git(root, ['ls-files', '--others', '--exclude-standard', '-z']))) files.set(path, null);
  return { root, files };
}

const isFile = (root, path) => Boolean(statSync(join(root, path), { throwIfNoEntry: false })?.isFile());
const within = (folder, path) => path === folder || path.startsWith(`${folder}/`);

// A short hash of everything in `source`, committed or not, and '' when there is nothing there.
// The knowledge base itself never counts.
export function fingerprint({ root, files }, source, kb) {
  const wanted = source.replace(/^\.\//, '').replace(/\/+$/, '');
  const paths = [...files.keys()].filter((path) => within(wanted, path) && !within(kb, path));
  const changed = paths.filter((path) => files.get(path) === null && isFile(root, path));
  if (changed.length) {
    const hashes = git(root, ['hash-object', '--stdin-paths'], changed.join('\n'))?.trim().split('\n') ?? [];
    changed.forEach((path, i) => files.set(path, hashes[i] ?? 'unreadable'));
  }
  const present = paths.filter((path) => files.get(path) !== null).sort();
  if (!present.length) return '';
  const hash = createHash('sha256');
  for (const path of present) hash.update(`${path}\0${files.get(path)}\n`);
  return hash.digest('hex').slice(0, 12);
}

export function sourcesOf(text) {
  const lines = (text.match(FRONT_MATTER)?.[1] ?? '').split(/\r?\n/);
  const start = lines.findIndex((line) => /^sources:\s*$/.test(line));
  const sources = [];
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    const found = line.match(/^\s+(?:-\s+)?(.+?)(?::\s*([0-9a-f]{12})?)?\s*$/);
    if (!found) break;
    sources.push({ path: found[1], mark: found[2] ?? '' });
  }
  return sources;
}

export const frontMatter = (sources) => `---\nsources:\n${sources.map(({ path, mark }) => `  ${path}: ${mark}`.trimEnd()).join('\n')}\n---\n`;

export function pagesIn(root, kb) {
  return readdirSync(join(root, kb), { recursive: true })
    .map((path) => path.replace(/\\/g, '/'))
    .filter((path) => path.endsWith('.md'))
    .sort();
}

const withoutFences = (text) => text.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1[ \t]*$/gm, '');

export function linksIn(text) {
  const prose = withoutFences(text).replace(/`[^`\n]*`/g, '');
  const inline = /\]\(\s*<?((?:[^()\s<>]|\([^()\s]*\))+)>?(?:\s+["'][^)]*["'])?\s*\)/g;
  const reference = /^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)>?/gm;
  return [...prose.matchAll(inline), ...prose.matchAll(reference)].map((found) => found[1]);
}

// The same anchors GitHub gives headings.
export function anchorsIn(text) {
  const seen = new Map();
  const anchors = new Set([...text.matchAll(/<a\s+(?:id|name)="([^"]+)"/g)].map((found) => found[1]));
  for (const [, heading] of withoutFences(text).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const slug = heading.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-');
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    anchors.add(count ? `${slug}-${count}` : slug);
  }
  return anchors;
}

// existsSync says yes to the wrong capitals on macOS and Windows; GitHub does not.
function exists(root, path) {
  let folder = root;
  for (const part of path.split('/').filter((name) => name && name !== '.')) {
    if (part !== '..' && !readdirSync(folder).includes(part)) return false;
    folder = join(folder, part);
    if (!existsSync(folder)) return false;
    if (!statSync(folder).isDirectory()) return !path.endsWith(`${part}/`) && path.endsWith(part);
  }
  return true;
}

// Paths written as `src/api/server.ts` that are gone. Only counts when the first folder exists,
// so `application/json` and `origin/main` are left alone.
function missingMentions(root, text) {
  const missing = new Set();
  for (const [, code] of withoutFences(text).matchAll(/`([^`\s]+)`/g)) {
    const path = code.replace(/:\d+(-\d+)?$/, '');
    if (!path.includes('/') || /[*<>{}$|\\:]|^[@~/.-]|^node_modules\//.test(path)) continue;
    if (exists(root, path.split('/')[0]) && !exists(root, path)) missing.add(path);
  }
  return missing;
}

// The codebase map lists folders, so it goes out of date when one appears or disappears.
function mapProblems({ root, files }, kb, text) {
  const listed = [...text.matchAll(/^\|\s*`([^`]+)\/`\s*\|/gm)].map((found) => found[1]);
  const top = new Set([...files.keys()].filter((path) => path.includes('/')).map((path) => path.split('/')[0]));
  const missing = [...top].sort().filter((folder) => !folder.startsWith('.') && folder !== kb.split('/')[0] && !text.includes(`\`${folder}/`) && existsSync(join(root, folder)));
  return [
    ...listed.filter((folder) => !exists(root, folder)).map((folder) => ['broken', `lists ${folder}/, which does not exist`]),
    ...missing.map((folder) => ['stale', `says nothing about ${folder}/`]),
  ];
}

export function check(root, kb) {
  const tree = readTree(root);
  const problems = [];
  const add = (kind, page, text) => problems.push({ kind, page, text });
  const texts = new Map(pagesIn(root, kb).map((page) => [page, readFileSync(join(root, kb, page), 'utf8')]));
  const links = new Map();

  for (const [page, text] of texts) {
    const found = new Set();
    for (const link of linksIn(text)) {
      if (/^([a-z][a-z0-9+.-]*:|\/\/)/i.test(link)) continue;
      const [path, anchor] = link.split('#');
      const target = path ? posix.normalize(path.startsWith('/') ? path.slice(1) : posix.join(kb, posix.dirname(page), decodeURI(path))) : posix.join(kb, page);
      if (target.startsWith('..') || !exists(root, target)) {
        add('broken', page, `links to ${link}, which does not exist`);
        continue;
      }
      if (anchor && target.endsWith('.md') && !anchorsIn(readFileSync(join(root, target), 'utf8')).has(decodeURI(anchor))) add('broken', page, `links to ${link}, but there is no such heading`);
      const inside = posix.relative(kb, target);
      for (const other of texts.keys()) if (other === inside || posix.dirname(other) === inside) found.add(other);
    }
    links.set(page, found);
    // A decision describes the past, so files it names may be gone.
    if (!page.startsWith('decisions/')) for (const path of missingMentions(root, text)) add('broken', page, `mentions ${path}, which does not exist`);

    if (page === 'codebase.md' && tree) for (const [kind, what] of mapProblems(tree, kb, text)) add(kind, page, what);

    for (const { path, mark } of tree ? sourcesOf(text) : []) {
      const now = fingerprint(tree, path, kb);
      if (now === '') add('stale', page, `describes ${path}, which does not exist`);
      else if (!mark) add('stale', page, `was never compared with ${path}`);
      else if (mark !== now) add('stale', page, `${path} has changed since this page was checked`);
    }
    const open = text.match(TODO)?.length ?? 0;
    if (open && page !== 'README.md') add('unfinished', page, `${open} question${open === 1 ? '' : 's'} to answer`);
  }

  const reached = new Set(['README.md']);
  for (const page of reached) for (const next of links.get(page) ?? []) reached.add(next);
  for (const page of texts.keys()) if (!reached.has(page)) add('lost', page, 'cannot be reached from README.md');
  return { pages: texts.size, problems };
}

export function mark(root, kb, page, tree = readTree(root)) {
  const file = join(root, kb, page);
  const text = readFileSync(file, 'utf8');
  const sources = sourcesOf(text);
  if (!sources.length) return false;
  if (!tree) throw new Error('this is not a git repository, so there is nothing to compare with');
  const marked = sources.map(({ path }) => ({ path, mark: fingerprint(tree, path, kb) }));
  // Only the list of sources is rewritten; anything else in the front matter stays.
  const front = text.match(FRONT_MATTER)[0];
  const listed = /^sources:[ \t]*\r?\n(?:[ \t]+.*(?:\r?\n|$))+/m;
  const lines = marked.map((source) => `  ${source.path}: ${source.mark}`.trimEnd()).join('\n');
  writeFileSync(file, front.replace(listed, () => `sources:\n${lines}\n`) + text.slice(front.length));
  return true;
}

export function kbFolder(root) {
  try {
    return JSON.parse(readFileSync(join(root, '.harness/manifest.json'), 'utf8')).kb ?? 'docs/kb';
  } catch {
    return 'docs/kb';
  }
}

const KINDS = ['broken', 'lost', 'stale', 'unfinished'];

export function report({ pages, problems }) {
  const order = [...problems].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const lines = order.map(({ kind, page, text }) => `  ${kind.padEnd(11)}${page}: ${text}`);
  const counts = KINDS.map((kind) => [kind, problems.filter((problem) => problem.kind === kind).length]).filter(([, count]) => count);
  const summary = counts.length ? counts.map(([kind, count]) => `${count} ${kind}`).join(', ') : 'every page is linked, finished and up to date';
  return [...lines, ...(lines.length ? [''] : []), `${pages} pages: ${summary}`].join('\n');
}

export function main(root, [command, ...rest]) {
  const kb = kbFolder(root);
  if (!existsSync(join(root, kb))) throw new Error(`there is no knowledge base in ${kb} yet`);
  if (command === 'check') {
    const result = check(root, kb);
    console.log(report(result));
    const failing = rest.includes('--strict') ? KINDS : ['broken', 'lost'];
    return result.problems.some((problem) => failing.includes(problem.kind)) ? 1 : 0;
  }
  if (command === 'mark' && rest.length) {
    const all = pagesIn(root, kb);
    const named = rest.map((name) => name.replace(/\\/g, '/').replace(/^\.\//, '').replace(`${kb}/`, '').replace(/(\.md)?$/, '.md'));
    const unknown = named.filter((page) => !all.includes(page));
    if (!rest.includes('--all') && unknown.length) throw new Error(`no such page: ${unknown.join(', ')}`);
    const tree = readTree(root);
    for (const page of rest.includes('--all') ? all : named) {
      if (mark(root, kb, page, tree)) console.log(`marked ${page}`);
      else if (!rest.includes('--all')) console.log(`${page} names no sources, so there is nothing to compare it with`);
    }
    return 0;
  }
  console.log('Use: kb.mjs check [--strict] | kb.mjs mark <page>... | kb.mjs mark --all');
  return 2;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(resolve(dirname(fileURLToPath(import.meta.url)), '..'), process.argv.slice(2));
  } catch (error) {
    console.error(`kb: ${error.message}`);
    process.exitCode = 2;
  }
}
