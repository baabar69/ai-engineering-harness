#!/usr/bin/env node
// Runs before an AI coding agent uses a tool, and stops the calls that are hard to undo.
// The agent sends the call as JSON on stdin. The answer is "deny", "ask", or nothing (carry on).
//
//   node .harness/guard.mjs claude        for Claude Code, where "ask" shows you a question
//   node .harness/guard.mjs codex         for Codex, whose hooks cannot ask: those calls are denied
//   node .harness/guard.mjs --staged      for a git pre-commit hook: exit 1 if a secret is staged
//   node .harness/guard.mjs --names .env  prints the variable names in a file, never the values
//   node .harness/guard.mjs --rules       prints the rules as a Markdown table
//
// Optional settings, in .harness/guard.json: { "allow": ["fixtures/*.pem"], "off": ["rule-id"] }
//
// This is a seat belt, not a sandbox. It reads commands; it cannot see what a script does.

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SELF = basename(HERE) === '.harness' ? '.harness/guard.mjs' : `"${join(HERE, 'guard.mjs')}"`;

export const RULES = {
  'secret-read': {
    decision: 'deny',
    stops: 'Reading a file that holds secrets: `.env`, private keys, cloud and registry logins',
    say: (what) => `${what} holds secrets, and reading it would put them in this conversation. For the variable names only, run: node ${SELF} --names <file>. To run a program with them, load the file without printing it (node --env-file=.env app.js).`,
  },
  'secret-commit': {
    decision: 'deny',
    stops: 'Committing a secrets file, or a line that looks like an API key, a token or a private key',
    say: (what) => `This commit would include ${what}. Take it out first. If the key is real, it also has to be replaced.`,
  },
  'disk-wipe': {
    decision: 'deny',
    stops: 'Deleting the root folder, a home folder or a system folder, or writing straight to a disk',
    say: (what) => `"${what}" would destroy files far outside this project.`,
  },
  'secret-write': {
    decision: 'ask',
    stops: 'Writing, moving or adding to git a file that holds secrets',
    say: (what) => `This writes, moves or adds to git ${what}, a file that holds secrets.`,
  },
  'secret-print': {
    decision: 'ask',
    stops: 'Printing every environment variable, or one whose name looks like a secret',
    say: (what) => `This prints ${what}, so any secret in it ends up in this conversation. To see whether a variable is set, use: [ -n "$NAME" ] && echo set`,
  },
  'folder-delete': {
    decision: 'ask',
    stops: 'Deleting the whole project, a folder above it, `.git`, or a path that starts with a variable that may be empty',
    say: (what) => `This deletes ${what}.`,
  },
  'lost-work': {
    decision: 'ask',
    stops: 'Git commands that throw away uncommitted work, when there is work to lose',
    say: (what) => `${what}. Git cannot bring that work back.`,
  },
  'history-rewrite': {
    decision: 'ask',
    stops: 'Force-pushing, deleting a remote branch, or rewriting history',
    say: (what) => `${what} changes history that other people may already have.`,
  },
  'skipped-checks': {
    decision: 'ask',
    stops: 'Skipping the checks of a repository with `--no-verify`',
    say: (what) => `"${what}" skips the checks this repository set up. Fix what they report instead.`,
  },
  'data-loss': {
    decision: 'ask',
    stops: '`DROP`, `TRUNCATE`, `DELETE` without `WHERE`, and the reset commands of common database tools',
    say: (what) => `"${what}" deletes data. Check which database this is connected to.`,
  },
  'infrastructure': {
    decision: 'ask',
    stops: 'Destroying cloud resources, clusters, volumes or stacks',
    say: (what) => `"${what}" removes running infrastructure or its data.`,
  },
  'going-public': {
    decision: 'ask',
    stops: 'Publishing a package, releasing, deploying to production, merging a pull request, or changing a repository itself',
    say: (what) => `"${what}" reaches other people as soon as it runs.`,
  },
  'unseen-code': {
    decision: 'ask',
    stops: 'Running a script straight from the internet',
    say: (what) => `This runs ${what} without anyone having read it. Download it, read it, then run it.`,
  },
  'open-permissions': {
    decision: 'ask',
    stops: 'Making a whole folder writable by everyone',
    say: (what) => `"${what}" lets every user and program on this machine change these files.`,
  },
  'guard-change': {
    decision: 'ask',
    stops: 'Changing this guard or the settings that run it',
    say: (what) => `This changes ${what}, which is part of the guard itself.`,
  },
};

// ---------------------------------------------------------------- settings

let settings = { allow: [], off: [] };

function loadSettings(cwd) {
  for (const folder of [HERE, join(process.env.CLAUDE_PROJECT_DIR || cwd, '.harness')]) {
    try {
      const found = JSON.parse(readFileSync(join(folder, 'guard.json'), 'utf8'));
      return { allow: found.allow ?? [], off: found.off ?? [] };
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`harness guard: ${join(folder, 'guard.json')} was ignored (${error.message})`);
    }
  }
  return { allow: [], off: [] };
}

function matches(path, glob) {
  const source = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*|\*|\?/g, (star) => ({ '**': '.*', '*': '[^/]*', '?': '[^/]' })[star]);
  return new RegExp(`(^|/)${source}$`).test(path);
}

// ---------------------------------------------------------------- paths

// With forward slashes and a capital drive letter. Git Bash on Windows writes C:\Users\x as /c/Users/x.
function tidy(path) {
  if (process.platform !== 'win32') return path;
  return path.replace(/\\/g, '/').replace(/^\/([a-z])(?=\/|$)/i, '$1:').replace(/^[a-z]:/, (drive) => drive.toUpperCase());
}

const home = () => tidy(homedir());
const absolute = (from, path) => tidy(resolve(from, tidy(path)));

// ---------------------------------------------------------------- which files hold secrets

const EXAMPLE = /\.(example|sample|template|tmpl|dist|defaults?|schema)$/i;
const KEY_FILE = /^(id_(rsa|dsa|ecdsa|ed25519)(_sk)?|\.netrc|_netrc|\.pgpass|\.git-credentials|\.htpasswd|credentials\.json|client_secret.*\.json|service[-_]account.*\.json|.+\.(pem|key|p12|pfx|jks|keystore|ppk|tfstate))$/i;
const IN_HOME = /^(\.aws\/credentials|\.npmrc|\.pypirc|\.docker\/config\.json|\.kube\/config|\.config\/gh\/hosts\.yml|\.config\/gcloud\/.+|\.azure\/.+|\.gnupg\/.+|\.ssh\/(?!config$|known_hosts|authorized_keys|.+\.pub$).+)$/;

export function isSecretPath(value) {
  const path = tidy(String(value).replace(/^file:\/\//, ''));
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return false; // a web address, not a file
  const name = path.split('/').pop();
  if (!name || settings.allow.some((glob) => matches(path, glob))) return false;
  if (/^\.env(rc)?$/i.test(name)) return true;
  if (/^\.env[.*?[{]/i.test(name)) return !EXAMPLE.test(name);
  if (KEY_FILE.test(name)) return true;
  const inHome = path.startsWith(`${home()}/`) ? path.slice(home().length + 1) : path.match(/^(?:~|\$\{?HOME\}?)\/(.+)$/)?.[1];
  return inHome ? IN_HOME.test(inHome) : false;
}

// A shell word can carry a path after "=", "@" or ":", as in --data=@.env or HEAD:.env
const secretIn = (word) => (word.includes('://') ? undefined : [word, ...['=', '@', ':'].map((mark) => word.slice(word.lastIndexOf(mark) + 1))].find(isSecretPath));

const GUARD_FILE = /(^|\/)(\.harness(\/(guard\.(mjs|json)|\*)?)?|\.claude\/settings\.json|\.codex\/hooks\.json)$/;
const isGuardPath = (path) => GUARD_FILE.test(path.replace(/\/$/, ''));

// ---------------------------------------------------------------- reading a shell command

// The index of the ")" that closes the "(" at `open`. Skips quotes and here-documents.
function closing(source, open) {
  let depth = 0;
  const ends = [];
  for (let i = open; i < source.length; i += 1) {
    const c = source[i];
    if (c === '\\') i += 1;
    else if (c === "'") i = until(source, "'", i + 1);
    else if (c === '"') {
      for (i += 1; i < source.length && source[i] !== '"'; i += 1) {
        if (source[i] === '\\') i += 1;
        else if (source.startsWith('$(', i)) i = closing(source, i + 1);
      }
    } else if (source.startsWith('<<', i) && source[i + 2] !== '<') {
      const mark = source.slice(i).match(/^<<-?\s*(['"]?)([\w.-]+)\1/);
      if (mark) {
        ends.push(mark[2]);
        i += mark[0].length - 1;
      }
    } else if (c === '\n') {
      while (ends.length) i = hereDocument(source, i, ends.shift()).end;
    } else if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return source.length;
}

function until(source, mark, from) {
  const at = source.indexOf(mark, from);
  return at < 0 ? source.length : at;
}

// Reads the lines after the newline at `newline`, up to the line that is only `mark`.
function hereDocument(source, newline, mark) {
  const lines = [];
  let at = newline;
  while (at < source.length) {
    const next = until(source, '\n', at + 1);
    const line = source.slice(at + 1, next);
    at = next;
    if (line.trim() === mark) break;
    lines.push(line);
  }
  return { text: lines.join('\n'), end: at };
}

// Splits a command line into the simple commands it runs.
//   words     the program and its arguments, without quotes
//   live      the same words, with the text the shell would not expand blanked out
//   writes    files it sends output into        reads     files it takes input from
//   body      here-document text                line      shared by the commands of one pipeline
//   nested    true inside $( ), where output does not reach the screen
export function readShell(source, depth = 0) {
  const commands = [];
  const waiting = [];
  let line = 0;
  let command;
  let word;
  let redirect;

  const begin = () => {
    command = { words: [], live: [], writes: [], reads: [], body: '', line, nested: false };
  };
  const add = (text, live = text) => {
    word ??= { text: '', live: '' };
    word.text += text;
    word.live += live;
  };
  const endWord = () => {
    if (!word) return;
    if (redirect === 'here') waiting.push({ command, mark: word.text });
    else if (redirect === 'writes' || redirect === 'reads') command[redirect].push(word.text);
    else if (!redirect) {
      command.words.push(word.text);
      command.live.push(word.live);
    }
    word = undefined;
    redirect = undefined;
  };
  const endCommand = (pipe = false) => {
    endWord();
    if (command.words.length || command.writes.length || command.reads.length) commands.push(command);
    if (!pipe) line += 1;
    begin();
  };
  const inner = (text) => {
    if (depth > 6) return;
    for (const found of readShell(text, depth + 1)) commands.push({ ...found, line: `${line}(${commands.length})${found.line}`, nested: true });
  };
  // Handles \, $( ) and ` ` the same way inside and outside double quotes. Returns the new index.
  const special = (i) => {
    if (source[i] === '\\') {
      if (source[i + 1] !== '\n') add(source[i + 1] ?? '', ' ');
      return i + 1;
    }
    const end = source[i] === '`' ? until(source, '`', i + 1) : closing(source, i + 1);
    inner(source.slice(i + (source[i] === '`' ? 1 : 2), end));
    add(source.slice(i, end + 1), '$()');
    return end;
  };
  const isSpecial = (i) => source[i] === '\\' || source[i] === '`' || source.startsWith('$(', i);

  begin();
  for (let i = 0; i < source.length; i += 1) {
    const c = source[i];
    const two = source.slice(i, i + 2);
    if (c === "'") {
      const end = until(source, "'", i + 1);
      add(source.slice(i + 1, end), ' '.repeat(end - i - 1));
      i = end;
    } else if (c === '"') {
      add('');
      for (i += 1; i < source.length && source[i] !== '"'; i += 1) {
        // Inside double quotes a backslash is only special before one of these.
        if (source[i] === '\\' && !/[$`"\\\n]/.test(source[i + 1] ?? '')) add('\\');
        else if (isSpecial(i)) i = special(i);
        else add(source[i]);
      }
    } else if (isSpecial(i) || two === '<(' || two === '>(') i = special(i);
    else if (c === '#' && !word) i = until(source, '\n', i) - 1;
    else if (c === '\n') {
      endCommand();
      while (waiting.length) {
        const next = waiting.shift();
        const { text, end } = hereDocument(source, i, next.mark);
        next.command.body = text;
        i = end;
      }
    } else if (/\s/.test(c)) endWord();
    else if (two === '&>') {
      endWord();
      redirect = 'writes';
      i += source[i + 2] === '>' ? 2 : 1;
    } else if (two === '&&' || two === '||') {
      endCommand();
      i += 1;
    } else if (c === '|') {
      endCommand(true);
      if (two === '|&') i += 1;
    } else if (c === '&' || c === ';' || c === '(' || c === ')') endCommand();
    else if (c === '>' || c === '<') {
      if (word && /^\d$/.test(word.text)) word = undefined;
      else endWord();
      if (source.startsWith('<<<', i)) {
        redirect = 'text';
        i += 2;
      } else if (two === '<<') {
        redirect = 'here';
        i += source[i + 2] === '-' ? 2 : 1;
      } else {
        redirect = c === '>' ? 'writes' : 'reads';
        if (two === '>>' || two === '>|' || two === '<>') i += 1;
        if (source[i + 1] === '&') {
          redirect = 'descriptor';
          i += 1;
        }
      }
    } else add(c);
  }
  endCommand();
  return commands;
}

const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'do', 'while', 'until', '!', '{', '}', 'time']);
// Programs that run another program, with their one-letter options that take a value.
const WRAPPERS = { sudo: 'ugpCrT', doas: 'uC', env: 'uSC', nohup: '', command: '', builtin: '', exec: 'a', nice: 'n', timeout: 'sk', xargs: 'nPILsEda', stdbuf: 'ioe', setsid: '', caffeinate: 'tw' };

const programName = (word = '') => word.split('/').pop().replace(/\.exe$/i, '').toLowerCase();

// Finds the program that really runs: "sudo env A=1 rm -rf x" is about rm.
function unwrap(command) {
  let from = 0;
  const { words } = command;
  const via = [];
  for (;;) {
    while (from < words.length && (KEYWORDS.has(words[from]) || /^[A-Za-z_]\w*\+?=/.test(words[from]))) from += 1;
    const name = programName(words[from]);
    if (!Object.hasOwn(WRAPPERS, name)) break;
    let next = from + 1;
    while (next < words.length && (words[next].startsWith('-') || (name === 'env' && /^\w+=/.test(words[next])))) {
      next += /^-[A-Za-z]$/.test(words[next]) && WRAPPERS[name].includes(words[next][1]) ? 2 : 1;
    }
    if (name === 'timeout') next += 1;
    if (next >= words.length) break;
    via.push(name);
    from = next;
  }
  return { ...command, name: programName(words[from]), args: words.slice(from + 1), live: command.live.slice(from + 1), via };
}

// ---------------------------------------------------------------- checking a shell command

const list = (text) => new Set(text.split(' '));
const READERS = list('cat tac bat batcat less more head tail nl grep egrep fgrep zgrep rg ag ack sed awk gawk cut sort uniq strings xxd hexdump od base64 base32 openssl diff sdiff cmp colordiff paste column fold jq yq curl wget http https nc ncat tar zip gzip 7z pbcopy xclip dd');
const PATTERN_FIRST = list('grep egrep fgrep zgrep rg ag ack sed awk gawk jq yq');
const COPIERS = list('cp mv rsync scp install');
const CHANGERS = list('rm mv cp tee truncate ln chmod unlink');
const SHELLS = list('sh bash zsh dash ksh fish');
const INTERPRETERS = list('python python3 node ruby perl php deno bun');
const RUNNERS = list('npx pnpm yarn npm bun bunx uv uvx poetry pipenv pdm bundle python python3 php ruby node dotenv dotenvx');
const DATABASES = list('psql mysql mariadb sqlite3 sqlcmd duckdb clickhouse-client cockroach snowsql bq mongosh mongo redis-cli');

const SQL_LOSS = /\b(drop\s+(table|database|schema|view|column|collection)\b[^;]{0,40}|truncate\s+(table\s+)?["`\w.]+|delete\s+from\s+["`\w.]+\s*(?=;|$)|flushall|flushdb|dropdatabase\(\)|\w+\.drop\(\)|deletemany\(\s*(\{\s*\})?\s*\))/im;

// Matched against the program and its arguments, from the start.
const PROGRAMS = [
  ['data-loss', /^prisma migrate reset\b/],
  ['data-loss', /^prisma db push\b.*--(force-reset|accept-data-loss)/],
  ['data-loss', /^(rails|rake) db:(drop|reset|truncate_all|migrate:reset)\b/],
  ['data-loss', /^artisan (migrate:(fresh|reset|refresh)|db:wipe)\b/],
  ['data-loss', /^manage\.py (flush|reset_db)\b/],
  ['data-loss', /^(sequelize|sequelize-cli) db:drop\b/],
  ['data-loss', /^typeorm schema:drop\b/],
  ['data-loss', /^supabase db reset\b/],
  ['data-loss', /^alembic downgrade base\b/],
  ['data-loss', /^mix ecto\.(drop|reset)\b/],
  ['infrastructure', /^(terraform|tofu|terragrunt)\b.* (destroy\b|apply\b.*-auto-approve)/],
  ['infrastructure', /^pulumi\b.* (destroy|down)\b/],
  ['infrastructure', /^(kubectl|oc)\b.* delete\b/],
  ['infrastructure', /^helm\b.* (uninstall|delete)\b/],
  ['infrastructure', /^aws s3 (rb\b|rm\b.*--recursive)/],
  ['infrastructure', /^aws\b.* (delete|terminate)-[\w-]+/],
  ['infrastructure', /^(gcloud|az|doctl)\b.* delete\b/],
  ['infrastructure', /^(docker|podman) (system prune|volume (rm|prune))\b/],
  ['infrastructure', /^(docker compose|podman compose|docker-compose)\b.* down\b.* (-v|--volumes)\b/],
  ['infrastructure', /^heroku\b.*(apps:destroy|pg:reset)\b/],
  ['infrastructure', /^(fly|flyctl)\b.* destroy\b/],
  ['going-public', /^(npm|pnpm|yarn|bun)( npm)? publish\b/],
  ['going-public', /^(cargo|uv|poetry|flit|hatch) publish\b/],
  ['going-public', /^(twine upload|gem push)\b/],
  ['going-public', /^gh (release (create|delete|edit)|repo (create|delete|edit|archive|rename)|pr merge)\b/],
  ['going-public', /^vercel\b.* --prod\b/],
  ['going-public', /^netlify deploy\b.* (--prod|-p)\b/],
  ['going-public', /^(fly|flyctl|firebase|wrangler|serverless|sls) deploy\b/],
  ['open-permissions', /^chmod\b(?=.* (-R|--recursive)\b).* 0?777\b/],
];

// Commands that print a login. Fine inside $( ) or a pipe, where the value goes to a program.
const PRINTS_LOGIN = /^(gh auth token|gh auth status\b.* (-t|--show-token)|heroku config|gcloud auth print-(access|identity)-token|aws configure export-credentials|kubectl get secrets?\b.* (-o|--output)|security find-(generic|internet)-password\b.* -w|(docker compose|docker-compose)\b.* config)\b/;

const SECRET_VARIABLE = /(^|_)(token|secret|passw(or)?d|api_?key|private_?key|access_?key|credentials?)(_|$)/i;

function git(cwd, ...args) {
  try {
    return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
}

const countLines = (text) => text.split('\n').filter(Boolean).length;
const short = (args, letter) => args.some((arg) => /^-[A-Za-z]+$/.test(arg) && arg.includes(letter));

// The arguments that can name files. For grep and friends the first one is a pattern.
function filesOf({ name, args }) {
  const files = [];
  let pattern = PATTERN_FIRST.has(name);
  for (let i = 0; i < args.length; i += 1) {
    if (pattern && /^(-e|-f|--regexp|--file)$/.test(args[i])) {
      pattern = false;
      i += 1;
    } else if (args[i].startsWith('-') && args[i] !== '-') {
      if (/^(-g|--glob|--iglob|--include)$/.test(args[i])) files.push(args[(i += 1)] ?? '');
      else if (args[i].includes('=')) files.push(args[i]);
    } else if (pattern && !/^\d+$/.test(args[i])) pattern = false;
    else files.push(args[i]);
  }
  return files;
}

const FAR_AWAY = /^([A-Za-z]:)?\/((bin|boot|dev|etc|home|lib|opt|private|proc|root|sbin|sys|usr|var|Applications|Library|System|Users|Volumes|Windows)|(home|Users)\/[^/]+)?\/?$/;

// What deleting `target` would really take with it: 'far', a description, or undefined.
function deletes(target, live, cwd, project) {
  if (/^\$\{?(?!HOME\b)\w+\}?\/\*?$/.test(live)) return `"${target}", which is the root folder if that variable is empty`;
  if (/^\$/.test(live) && !/^\$\{?HOME\b/.test(live)) return undefined;
  const plain = target.replace(/(^|\/)\.?\*$/, '$1').replace(/^(~|\$\{?HOME\}?)(?=\/|$)/, home());
  const full = absolute(cwd, plain || '.');
  if (FAR_AWAY.test(full) || full === home()) return 'far';
  const root = absolute(project, '.');
  if (full === root) return 'everything in this project';
  if (root.startsWith(`${full}/`)) return `"${target}", a folder that contains this project`;
  if (full.endsWith('/.git')) return `"${target}", the whole git history`;
  return undefined;
}

function checkGit(command, at, hit) {
  let { args } = command;
  let cwd = at.cwd;
  while (args[0]?.startsWith('-')) {
    if (args[0] === '-C') cwd = absolute(cwd, args[1] ?? '.');
    args = args.slice(['-C', '-c', '--git-dir', '--work-tree'].includes(args[0]) ? 2 : 1);
  }
  const [sub, ...rest] = args;
  const has = (...flags) => rest.some((arg) => flags.includes(arg));
  const secret = rest.map(secretIn).find(Boolean);
  const paths = rest.includes('--') ? rest.slice(rest.indexOf('--') + 1) : has('.') ? ['.'] : [];
  const discards = (what, scope = []) => {
    const status = git(cwd, 'status', '--porcelain', '--untracked-files=no', '--', ...scope);
    const count = status === null ? 0 : countLines(status);
    if (count) hit('lost-work', `"git ${what}" throws away uncommitted changes in ${count} file${count === 1 ? '' : 's'}`);
  };

  if (sub === 'push') {
    if (has('--force', '--mirror') || short(rest, 'f') || rest.some((arg) => /^\+\S/.test(arg))) hit('history-rewrite', 'A forced push');
    else if (has('--delete', '-d') || rest.some((arg) => /^:\S/.test(arg))) hit('history-rewrite', 'Deleting a remote branch');
    if (has('--no-verify')) hit('skipped-checks', 'git push --no-verify');
  } else if (sub === 'commit') {
    const flags = rest.filter((arg, i) => !/^(-[A-Za-z]*[mFCct]|--(message|file|author|date|template|trailer))$/.test(rest[i - 1] ?? ''));
    if (flags.includes('--no-verify') || short(flags, 'n')) hit('skipped-checks', 'git commit --no-verify');
    const all = flags.includes('--all') || short(flags, 'a');
    for (const what of secretsInCommit(cwd, { all: all || at.added, untracked: at.added })) hit('secret-commit', what);
  } else if (sub === 'add' || sub === 'stage') {
    at.added = true;
    if (secret && !has('--dry-run', '-n')) hit('secret-write', secret);
  } else if (sub === 'reset' && has('--hard')) discards('reset --hard');
  else if (sub === 'checkout' && (paths.length || has('--force', '-f'))) discards('checkout', paths);
  else if (sub === 'switch' && has('--discard-changes', '--force', '-f')) discards('switch --discard-changes');
  else if (sub === 'restore' && (!has('--staged', '-S') || has('--worktree', '-W'))) discards('restore', rest.filter((arg) => !arg.startsWith('-')));
  else if (sub === 'clean' && (short(rest, 'f') || has('--force')) && !short(rest, 'n') && !has('--dry-run')) {
    const count = countLines(git(cwd, 'ls-files', '--others', ...(short(rest, 'x') || short(rest, 'X') ? [] : ['--exclude-standard'])) ?? '');
    if (count) hit('lost-work', `"git clean" deletes ${count} file${count === 1 ? '' : 's'} that ${count === 1 ? 'was' : 'were'} never committed`);
  } else if (sub === 'stash' && ['drop', 'clear'].includes(rest[0])) hit('lost-work', `"git stash ${rest[0]}" deletes work that was set aside`);
  else if (sub === 'filter-branch' || sub === 'filter-repo') hit('history-rewrite', `"git ${sub}"`);
  else if (secret && (['show', 'diff', 'blame', 'annotate', 'cat-file', 'grep', 'archive'].includes(sub) || (sub === 'log' && (has('-p', '--patch') || short(rest, 'p'))))) hit('secret-read', secret);
}

function checkShell(text, at, hit, depth = 0) {
  const commands = readShell(text).map(unwrap);
  for (const command of commands) {
    const { name, args, live, line } = command;
    const pipeline = commands.filter((other) => other.line === line);
    const pipedOn = pipeline.at(-1) !== command;
    const files = filesOf(command);
    const secret = files.map(secretIn).find(Boolean);
    const full = [name, ...args].join(' ');

    if (name === 'cd' && args[0] && !args[0].startsWith('$')) at.cwd = absolute(at.cwd, args[0].replace(/^~(?=\/|$)/, home()));

    // Secrets
    for (const file of command.reads.filter(isSecretPath)) hit('secret-read', file);
    for (const file of command.writes.filter(isSecretPath)) hit('secret-write', file);
    if (secret) {
      const plain = files.filter((file) => !file.startsWith('-'));
      if (COPIERS.has(name)) hit(plain.slice(0, -1).some(secretIn) ? 'secret-read' : 'secret-write', secret);
      else if (name === 'tee' || name === 'ln' || (name === 'sed' && args.some((arg) => /^(-[a-z]*i|--in-place)/.test(arg)))) hit('secret-write', secret);
      else if (READERS.has(name)) hit('secret-read', secret);
      else if (name === 'find' && args.some((arg) => /^-(exec|execdir|ok)$/.test(arg))) hit('secret-read', secret);
    }
    if (command.via.includes('xargs') && READERS.has(name)) {
      const listed = pipeline.flatMap((other) => other.words).map(secretIn).find(Boolean);
      if (listed) hit('secret-read', listed);
    }
    if (INTERPRETERS.has(name)) {
      const code = [command.body, ...args.filter((_, i) => /^(-[cepr]|--eval|--print)$/.test(args[i - 1] ?? ''))].join('\n');
      const named = [...code.matchAll(/(?<=["'`\s(/]|^)\.env[\w.-]*(?=["'`\s)]|$)/g)].map(([file]) => file).find(isSecretPath);
      if (named) hit('secret-read', named);
    }
    if (!command.nested) {
      const dumps = (name === 'env' && !args.length) || (name === 'printenv' && !args.length) || (name === 'export' && (!args.length || args[0] === '-p'));
      if (dumps) hit('secret-print', 'every environment variable');
      if (name === 'printenv' && args.some((arg) => SECRET_VARIABLE.test(arg))) hit('secret-print', args.find((arg) => SECRET_VARIABLE.test(arg)));
      if ((name === 'echo' || name === 'printf') && !pipedOn && !command.writes.length) {
        for (const [, variable, alternative] of live.join(' ').matchAll(/\$\{?([A-Za-z_]\w*)(:?\+)?/g)) {
          if (!alternative && SECRET_VARIABLE.test(variable)) hit('secret-print', `$${variable}`);
        }
      }
      if (!pipedOn && PRINTS_LOGIN.test(full)) hit('secret-print', `the output of "${full.slice(0, 60)}"`);
    }

    // Deleting
    if (name === 'rm' && (short(args, 'r') || short(args, 'R') || args.includes('--recursive'))) {
      args.forEach((arg, i) => {
        if (arg.startsWith('-')) return;
        const what = deletes(arg, live[i], at.cwd, at.project);
        if (what === 'far') hit('disk-wipe', `rm -r ${arg}`);
        else if (what) hit('folder-delete', what);
      });
    }
    if (name === 'find' && (args.includes('-delete') || /-exec(dir)? rm\b/.test(full))) {
      for (const [i, arg] of args.entries()) {
        if (/^[-(!]/.test(arg)) break;
        if (deletes(arg, live[i], at.cwd, at.project) === 'far') hit('folder-delete', `files across the whole of ${arg}`);
      }
    }
    if (name === 'dd' && args.some((arg) => /^of=\/dev\/(?!null|stdout|stderr)/.test(arg))) hit('disk-wipe', full);
    if (/^mkfs(\.|$)/.test(name) || (name === 'diskutil' && /^(erase|partition)/i.test(args[0] ?? ''))) hit('disk-wipe', full);

    // Everything else
    if (name === 'git') checkGit(command, at, hit);
    if (DATABASES.has(name)) {
      const loss = pipeline.flatMap((other) => [...other.words, other.body]).map((part) => part.match(SQL_LOSS)?.[0]).find(Boolean);
      if (loss) hit('data-loss', loss.trim());
    }
    if (!/ --dry-run\b(?!=none)/.test(full)) {
      const starts = RUNNERS.has(name) ? args.map((_, i) => i + 1) : [];
      for (const start of [0, ...starts]) {
        const run = [programName([name, ...args][start]), ...args.slice(start)].join(' ');
        for (const [rule, pattern] of PROGRAMS) if (pattern.test(run)) hit(rule, run.match(pattern)[0]);
      }
    }
    const runsInput = !args.some((arg) => /^(-[cemp]|--eval)$/.test(arg)) && (args.every((arg) => arg.startsWith('-')) || args[0] === '-s' || args[0] === '-');
    const downloaded = pipeline.slice(0, pipeline.indexOf(command)).some((other) => ['curl', 'wget'].includes(other.name));
    if ((SHELLS.has(name) || INTERPRETERS.has(name)) && downloaded && runsInput) hit('unseen-code', 'a script from the internet');
    if ((SHELLS.has(name) || name === 'eval' || name === 'source' || name === '.') && args.some((arg) => /[$<]\(\s*(curl|wget)\b/.test(arg))) hit('unseen-code', 'a script from the internet');

    const changed = [...command.writes, ...(CHANGERS.has(name) || (name === 'sed' && short(args, 'i')) ? files : [])].find(isGuardPath);
    if (changed) hit('guard-change', changed);

    // Commands inside commands
    if (depth < 4) {
      if (SHELLS.has(name)) {
        const flag = args.findIndex((arg) => /^-[a-z]*c$/.test(arg));
        if (flag >= 0) checkShell(args[flag + 1] ?? '', at, hit, depth + 1);
        else if (command.body) checkShell(command.body, at, hit, depth + 1);
      } else if (name === 'eval') checkShell(args.join(' '), at, hit, depth + 1);
    }
  }
}

// ---------------------------------------------------------------- secrets in a commit

const KEY_SHAPES = [
  ['an AWS access key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ['a GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}/],
  ['a Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{20,}/],
  ['a Stripe live key', /\b[rs]k_live_[A-Za-z0-9]{20,}/],
  ['an Anthropic API key', /\bsk-ant-[A-Za-z0-9_-]{32,}/],
  ['an OpenAI API key', /\bsk-(proj-|svcacct-)?(?!ant-)[A-Za-z0-9_-]{40,}/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['an npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  ['a PyPI token', /\bpypi-AgEI[A-Za-z0-9_-]{50,}/],
  ['a SendGrid key', /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}/],
  ['a private key', /-----BEGIN ([A-Z]+ )*PRIVATE KEY( BLOCK)?-----/],
  ['a database address with a password', /\b(postgres(ql)?|mysql|mongodb(\+srv)?|rediss?|amqps?):\/\/[^\s:@/]+:(?!\$|<|\{|x+@|\*+@|password@|postgres@|example)[^\s@/]{8,}@(?!localhost|127\.0\.0\.1)/i],
];

export function keyShape(line) {
  if (line.includes('harness:allow-secret')) return undefined;
  return KEY_SHAPES.find(([, shape]) => shape.test(line))?.[0];
}

function secretsInCommit(cwd, { all = false, untracked = false } = {}) {
  const found = new Set();
  const scope = all ? ['HEAD'] : ['--cached'];
  const names = git(cwd, 'diff', ...scope, '--name-only', '--diff-filter=ACMR', '-z') ?? '';
  for (const file of names.split('\0').filter(Boolean)) if (isSecretPath(file)) found.add(file);
  let file = '';
  for (const line of (git(cwd, 'diff', ...scope, '-U0', '--no-color', '--no-ext-diff') ?? '').split('\n')) {
    if (line.startsWith('+++ ')) file = line.slice(4).replace(/^b\//, '');
    else if (line[0] === '+') {
      const shape = keyShape(line);
      if (shape && !settings.allow.some((glob) => matches(file, glob))) found.add(`${shape} in ${file}`);
    }
  }
  if (untracked) {
    const root = git(cwd, 'rev-parse', '--show-toplevel')?.trim();
    for (const path of (root && git(root, 'ls-files', '--others', '--exclude-standard', '-z') || '').split('\0').filter(Boolean)) {
      if (isSecretPath(path)) found.add(path);
      else if (!settings.allow.some((glob) => matches(path, glob)) && statSync(join(root, path), { throwIfNoEntry: false })?.size < 1e6) {
        const shape = readFileSync(join(root, path), 'utf8').split('\n').map(keyShape).find(Boolean);
        if (shape) found.add(`${shape} in ${path}`);
      }
    }
  }
  return found;
}

// ---------------------------------------------------------------- one tool call

export function check({ tool_name: tool, tool_input: input = {}, cwd = process.cwd() }) {
  settings = loadSettings(cwd);
  const found = new Map();
  const hit = (rule, what) => {
    if (!settings.off.includes(rule)) found.set(`${rule} ${what}`, { rule, decision: RULES[rule].decision, reason: RULES[rule].say(what) });
  };
  const text = Array.isArray(input.command) ? (input.command.find((_, i) => /^-[a-z]*c$/.test(input.command[i - 1] ?? '')) ?? input.command.join(' ')) : String(input.command ?? '');
  const path = String(input.file_path ?? input.notebook_path ?? input.path ?? '').replace(/\\/g, '/');

  if (tool === 'Bash') checkShell(text, { cwd, project: process.env.CLAUDE_PROJECT_DIR || cwd, added: false }, hit);
  else if (tool === 'Read' || tool === 'Grep') {
    const secret = [path, input.glob ?? ''].find(isSecretPath);
    if (secret) hit('secret-read', secret);
  } else {
    const written = tool === 'apply_patch' ? [...text.matchAll(/^\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+)$/gm)].map((match) => match[1].trim()) : [path];
    for (const file of written) {
      if (isSecretPath(file)) hit('secret-write', file);
      if (isGuardPath(file)) hit('guard-change', file);
    }
  }
  return [...found.values()];
}

export function answer(agent, findings) {
  if (!findings.length) return '';
  const denied = findings.filter((finding) => finding.decision === 'deny');
  const shown = denied.length ? denied : findings;
  let decision = denied.length ? 'deny' : 'ask';
  let reason = shown.map((finding) => finding.reason).join(' ');
  if (agent === 'codex' && decision === 'ask') {
    decision = 'deny';
    reason += ' Codex hooks cannot show a question, so this was stopped. Tell the person what you wanted to run and let them run it.';
  }
  const rules = [...new Set(shown.map((finding) => finding.rule))].join(', ');
  return JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: decision, permissionDecisionReason: `${reason} (harness guard: ${rules})` } });
}

export const rulesTable = () => ['| Rule | Answer | What it stops |', '|---|---|---|', ...Object.entries(RULES).map(([id, rule]) => `| \`${id}\` | ${rule.decision} | ${rule.stops} |`)].join('\n');

function main([mode, file]) {
  if (mode === '--rules') return console.log(rulesTable());
  if (mode === '--names') {
    const names = readFileSync(file, 'utf8').split('\n').map((line) => line.match(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/)?.[1]);
    return console.log([...new Set(names.filter(Boolean))].join('\n'));
  }
  if (mode === '--staged') {
    settings = loadSettings(process.cwd());
    const found = [...secretsInCommit(process.cwd())];
    for (const what of found) console.error(`harness guard: this commit would include ${what}`);
    process.exitCode = found.length ? 1 : 0;
    return undefined;
  }
  const output = answer(mode, check(JSON.parse(readFileSync(0, 'utf8'))));
  if (output) console.log(output);
  return undefined;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(`harness guard could not check this call: ${error.message}`);
    process.exitCode = 1;
  }
}
