// Sets up the knowledge base: a page for each thing this repository really has, filled in with
// what its files already say. What the files cannot say becomes a question, marked TODO(kb).

import { readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { fingerprint, frontMatter, readTree } from '../tools/kb.mjs';
import { keysUnder } from './detect.mjs';
import { KB_SKILL, addInstructions, addSkill, ownTool, version } from './install.mjs';

const CODE = /\.(m?[jt]sx?|cjs|cts|vue|svelte|astro|py|rb|go|rs|php|java|kts?|cs|exs?)$/;
const ENV_IN_CODE = [
  /process\.env\.([A-Z][A-Z0-9_]+)/g,
  /process\.env\[\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
  /import\.meta\.env\.([A-Z][A-Z0-9_]+)/g,
  /(?:Deno|Bun)\.env(?:\.get\(\s*['"]|\.)([A-Z][A-Z0-9_]+)/g,
  /os\.environ(?:\.get\(|\[)\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
  /os\.getenv\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
  /\bENV(?:\.fetch\(|\[)\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
  /os\.(?:Getenv|LookupEnv)\(\s*"([A-Z][A-Z0-9_]+)"/g,
  /env(?:::var(?:_os)?\(|!\()\s*"([A-Z][A-Z0-9_]+)"/g,
  /\b(?:getenv|env)\(\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
  /\$_ENV\[\s*['"]([A-Z][A-Z0-9_]+)['"]/g,
  /System\.(?:getenv|get_env|fetch_env!?)\(\s*"([A-Z][A-Z0-9_]+)"/g,
  /GetEnvironmentVariable\(\s*"([A-Z][A-Z0-9_]+)"/g,
];
const SYSTEM_NAMES = /^(PATH|HOME|PWD|USER|SHELL|TMPDIR|TEMP|TERM|LANG|DEV|PROD|MODE|SSR|BASE_URL)$/;
const LOOKS_SECRET = /(^|_)(TOKEN|SECRET|PASSWORD|PASS|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY|CREDENTIALS?)(_|$)/;
const EXAMPLE_ENV = /(^|\/)\.env\.(example|sample|template|dist)$|(^|\/)(example|sample)\.env$/;

const FOLDERS = {
  '.github': 'GitHub workflows and templates', docs: 'Documentation', doc: 'Documentation', test: 'Tests', tests: 'Tests', __tests__: 'Tests', spec: 'Tests', e2e: 'End-to-end tests',
  scripts: 'Scripts for people and CI', public: 'Files served as they are', static: 'Files served as they are', migrations: 'Database migrations', examples: 'Examples',
};
const STORES = { postgres: 'PostgreSQL', postgis: 'PostgreSQL', pgvector: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', mongo: 'MongoDB', redis: 'Redis', valkey: 'Valkey', elasticsearch: 'Elasticsearch', opensearch: 'OpenSearch', clickhouse: 'ClickHouse', rabbitmq: 'RabbitMQ', kafka: 'Kafka', minio: 'MinIO (file storage)', qdrant: 'Qdrant', nats: 'NATS' };
const SCHEMAS = [
  [/(^|\/)schema\.prisma$/, 'Prisma schema'],
  [/(^|\/)drizzle\.config\.[a-z]+$/, 'Drizzle settings'],
  [/(^|\/)db\/schema\.rb$/, 'Rails schema'],
  [/(^|\/)alembic\.ini$/, 'Alembic settings'],
  [/(^|\/)(schema|structure)\.sql$/, 'SQL schema'],
];
const CI = [
  [/^\.gitlab-ci\.yml$/, 'GitLab CI'], [/^\.circleci\/config\.yml$/, 'CircleCI'], [/(^|\/)Jenkinsfile$/, 'Jenkins'],
  [/^azure-pipelines\.yml$/, 'Azure Pipelines'], [/^bitbucket-pipelines\.yml$/, 'Bitbucket Pipelines'],
];
const DEPLOY = [
  [/(^|\/)Dockerfile[^/]*$/, 'Container image'], [/(^|\/)vercel\.json$/, 'Vercel'], [/(^|\/)netlify\.toml$/, 'Netlify'], [/(^|\/)fly\.toml$/, 'Fly.io'],
  [/(^|\/)render\.yaml$/, 'Render'], [/(^|\/)Procfile$/, 'Heroku-style process list'], [/(^|\/)wrangler\.(toml|jsonc?)$/, 'Cloudflare Workers'],
  [/(^|\/)serverless\.ya?ml$/, 'Serverless Framework'], [/(^|\/)firebase\.json$/, 'Firebase'], [/(^|\/)Chart\.yaml$/, 'Helm chart'],
  [/(^|\/)kustomization\.ya?ml$/, 'Kustomize'], [/(^|\/)main\.tf$/, 'Terraform'], [/(^|\/)Pulumi\.yaml$/, 'Pulumi'],
];
const STYLE = [
  [/^\.editorconfig$/, 'Spaces, tabs and line endings'], [/^(eslint\.config\.\w+|\.eslintrc.*)$/, 'ESLint rules'], [/^(\.prettierrc.*|prettier\.config\.\w+)$/, 'Prettier formatting'],
  [/^biome\.jsonc?$/, 'Biome rules and formatting'], [/^\.?ruff\.toml$/, 'Ruff rules'], [/^\.rubocop\.yml$/, 'RuboCop rules'], [/^\.golangci\.\w+$/, 'golangci-lint rules'],
  [/^\.?rustfmt\.toml$/, 'Rust formatting'], [/^\.?clippy\.toml$/, 'Clippy rules'], [/^\.clang-format$/, 'C and C++ formatting'], [/^tsconfig\.json$/, 'TypeScript strictness'],
  [/^\.pre-commit-config\.yaml$/, 'Checks before each commit'], [/^\.husky$/, 'Checks before each commit'], [/^commitlint\.config\.\w+$/, 'Commit message format'],
  [/^\.stylelintrc.*$/, 'Stylelint rules'], [/^\.swiftlint\.yml$/, 'SwiftLint rules'], [/^phpcs\.xml.*$/, 'PHP coding standard'], [/^phpstan\.neon.*$/, 'PHPStan rules'],
];

const cell = (text) => text.replaceAll('|', '\\|');
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map(() => '---|').join('')}`, ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`)].join('\n');
const code = (text) => `\`${text}\``;
const ask = (...questions) => questions.map((question) => `- TODO(kb): ${question}`).join('\n');

// What is really there: a file can be deleted and still be known to git.
function projectFiles({ root, files }) {
  return [...files.keys()]
    .filter((path) => !/(^|\/)(node_modules|vendor|dist|\.next)\//.test(path) && !/^(\.harness|\.claude|\.agents|\.codex)\//.test(path))
    .filter((path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile())
    .sort();
}

// ---------------------------------------------------------------- what the repository shows

function folderMap(files) {
  const group = (paths, depth) => {
    const found = new Map();
    for (const path of paths) {
      const parts = path.split('/');
      if (parts.length > depth) {
        const folder = parts.slice(0, depth).join('/');
        found.set(folder, [...(found.get(folder) ?? []), path]);
      }
    }
    return found;
  };
  const rows = [];
  const top = group(files, 1);
  for (const [folder, inside] of top) {
    rows.push([folder, inside]);
    const below = [...group(inside, 2)];
    const large = !FOLDERS[folder] && (inside.length > 30 || /^(apps|packages|services|src|lib|app|libs|crates)$/.test(folder));
    if (large && below.length > 1 && below.length <= 25) rows.push(...below);
  }
  return rows.map(([folder, inside]) => {
    const types = new Map();
    for (const path of inside) {
      const type = posix.extname(path);
      if (type) types.set(type, (types.get(type) ?? 0) + 1);
    }
    const mostly = [...types].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([type]) => code(type)).join(', ');
    return { folder, count: inside.length, mostly, about: FOLDERS[folder.split('/').pop()] };
  });
}

function services(root, files) {
  return files.filter((path) => /(^|\/)(docker-)?compose[\w.-]*\.ya?ml$/.test(path)).slice(0, 3).flatMap((file) => (
    Object.entries(keysUnder(readFileSync(join(root, file), 'utf8'), 'services')).map(([name, text]) => {
      const image = text.match(/^image:\s*["']?([^\s"']+)/m)?.[1] ?? '';
      const store = Object.entries(STORES).find(([word]) => new RegExp(`(^|/)${word}[\\w-]*(:|@|$)`).test(image));
      return { name, file, image, store: store?.[1] };
    })
  ));
}

function variables(root, files) {
  const found = new Map();
  const at = (name) => {
    if (!found.has(name)) found.set(name, { name, example: false, places: [] });
    return found.get(name);
  };
  const examples = files.filter((path) => EXAMPLE_ENV.test(path));
  for (const path of examples) {
    for (const [, name] of readFileSync(join(root, path), 'utf8').matchAll(/^\s*#?\s*(?:export\s+)?([A-Z][A-Z0-9_]+)\s*=/gm)) at(name).example = true;
  }
  for (const path of files.filter((file) => CODE.test(file)).slice(0, 5000)) {
    const file = join(root, path);
    if (statSync(file).size > 300_000) continue;
    const text = readFileSync(file, 'utf8');
    if (!/env/i.test(text)) continue;
    for (const pattern of ENV_IN_CODE) {
      for (const [, name] of text.matchAll(pattern)) {
        if (!SYSTEM_NAMES.test(name) && !at(name).places.includes(path)) at(name).places.push(path);
      }
    }
  }
  return { examples, list: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}

const matching = (files, kinds) => files.flatMap((path) => kinds.filter(([pattern]) => pattern.test(path)).map(([, label]) => ({ path, label })));

function workflows(root, files) {
  return files.filter((path) => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)).map((path) => {
    const text = readFileSync(join(root, path), 'utf8');
    const name = text.match(/^name:\s*["']?(.+?)["']?\s*$/m)?.[1] ?? posix.basename(path);
    const inline = text.match(/^(?:on|"on"|'on'):[ \t]*(\S.*)$/m)?.[1].replace(/[[\]{}"']/g, '');
    const starts = inline ? inline.split(',').map((word) => word.trim()) : Object.keys({ ...keysUnder(text, 'on'), ...keysUnder(text, '"on"') });
    return { path, name, starts: starts.filter(Boolean).map((word) => word.replaceAll('_', ' ')).join(', ') };
  });
}

// ---------------------------------------------------------------- the pages

export function pagesFor(tree, detected) {
  const { root } = tree;
  const files = projectFiles(tree);
  const { name, description, main, parts } = detected;
  const pages = new Map();
  const add = (file, about, sources, text) => pages.set(file, { about, sources, text });

  add('overview.md', 'You are new here, or need to know who uses this and why', [], `# Overview

${description || `TODO(kb): In two or three sentences, what is ${name} and what is it for?`}

## Who uses it

${ask('Who are the users, and what does each kind of user come here to do?')}

## The main path

${ask('What does a user do first, step by step, and what do they get at the end? Name the file that handles each step.')}

## What it does not do

${ask('What do people often expect from this that it leaves out on purpose?')}
`);

  const running = services(root, files);
  const composeFiles = [...new Set(running.map((service) => service.file))];
  const all = [main, ...parts].filter((part) => part.stacks.length);
  add('architecture.md', 'You are about to add a part, or change how two parts talk to each other', composeFiles, `# Architecture

## The parts

${all.length ? table(['Where', 'Written in', 'Built with'], all.map((part) => [part.dir === '.' ? 'The root folder' : code(`${part.dir}/`), part.stacks.join(', '), part.builtWith.join(', ') || '-'])) : ask('Which parts does this system have, and what is each one built with?')}
${running.length ? `\n## What it needs running\n\n${table(['Service', 'Image', 'Set up in'], running.map((service) => [service.name, service.image ? code(service.image) : 'built here', code(service.file)]))}\n` : ''}
## How a request travels

${ask('Follow one typical request from start to finish. Which file handles it at each step, and what is passed on? A Mermaid diagram works well here.')}

## Why it is built this way

${ask('Which choices would surprise a new engineer, and what is the reason for each?')}
`);

  const map = folderMap(files);
  add('codebase.md', 'You need to find where something lives', [], `# Codebase map

${table(['Folder', 'Files', 'Mostly', 'What is in it'], map.map(({ folder, count, mostly, about }) => [code(`${folder}/`), String(count), mostly || '-', about ?? 'TODO(kb): what belongs here?']))}

## Where to start reading

${ask('Which three to five files explain most of this codebase, and in what order should someone read them?')}

## Where new code goes

${ask('Where does a new feature go, and where does its test go?')}
`);

  const stores = running.filter((service) => service.store);
  const schemas = matching(files, SCHEMAS);
  const migrations = [...new Set(files.map((path) => path.match(/^((?:.*\/)?(?:migrations|migrate|alembic\/versions))\//)?.[1]).filter(Boolean))];
  if (stores.length || schemas.length || migrations.length) {
    const models = schemas.filter(({ path }) => path.endsWith('.prisma')).flatMap(({ path }) => [...readFileSync(join(root, path), 'utf8').matchAll(/^model\s+(\w+)/gm)].map((found) => found[1]));
    add('data.md', 'You are about to read, store or change data', [...schemas.map(({ path }) => path), ...migrations.map((path) => `${path}/`)], `# Data

${stores.length ? `## Where data lives\n\n${table(['Store', 'Service', 'Set up in'], stores.map((service) => [service.store, service.name, code(service.file)]))}\n\n` : ''}${schemas.length || migrations.length ? `## Where its shape is defined\n\n${[...schemas.map(({ path, label }) => `- ${code(path)}: ${label}`), ...migrations.map((path) => `- ${code(`${path}/`)}: migrations`)].join('\n')}\n\n` : ''}## The main records

${models.length ? `The schema defines ${models.length} models: ${models.slice(0, 40).map(code).join(', ')}${models.length > 40 ? ' and more' : ''}.\n\n` : ''}${ask('Which five records matter most, what does each one stand for, and how do they belong to each other?')}

## Rules the database does not enforce

${ask('What must always be true about this data that only the code guarantees?', 'Which data is personal or confidential, and who may see it?')}
`);
  }

  const { examples, list } = variables(root, files);
  if (list.length) {
    add('configuration.md', 'You need a setting, or something works on one machine and not on another', examples, `# Configuration

Names only. Values never go in this file.

${table(['Variable', 'Used in', 'In the example file', 'Looks like a secret'], list.slice(0, 80).map(({ name: variable, places, example }) => [code(variable), places.slice(0, 2).map(code).join(', ') + (places.length > 2 ? ` and ${places.length - 2} more` : '') || '-', example ? 'yes' : 'no', LOOKS_SECRET.test(variable) ? 'yes' : 'no']))}
${list.length > 80 ? `\n${list.length - 80} more are used in the code.\n` : ''}
## Good to know

${ask('Which of these are needed to run the project locally, and where does a new engineer get them?', 'Which ones change what the product does, and how?')}
`);
  }

  const runs = workflows(root, files);
  const otherCi = matching(files, CI);
  const deploys = matching(files, DEPLOY).slice(0, 20);
  if (runs.length || otherCi.length || deploys.length) {
    add('operations.md', 'You are about to release, or something is wrong in production', [...(runs.length ? ['.github/workflows/'] : []), ...otherCi.map(({ path }) => path), ...deploys.map(({ path }) => path)], `# Operations

${runs.length ? `## What runs by itself\n\n${table(['Workflow', 'Starts on', 'File'], runs.map((run) => [run.name, run.starts || '-', code(run.path)]))}\n\n` : ''}${otherCi.length || deploys.length ? `## Build and deploy files\n\n${[...otherCi, ...deploys].map(({ path, label }) => `- ${code(path)}: ${label}`).join('\n')}\n\n` : ''}## Releasing

${ask('How does a merged change reach production, and who or what starts it?', 'How do you undo a release, and how long does it take?')}

## When something is wrong

${ask('Where are the logs, the errors and the alerts?', 'What has broken before, how did it show, and what fixed it?')}
`);
  }

  const top = [...new Set(files.map((path) => path.split('/')[0]))];
  const style = matching(top, STYLE);
  add('conventions.md', 'You are about to write or review code here', style.map(({ path }) => (path === '.husky' ? '.husky/' : path)), `# Conventions

${style.length ? `## What the tools already check\n\n${style.map(({ path, label }) => `- ${code(path)}: ${label}`).join('\n')}\n\n` : ''}## What the tools do not check

${ask('What do reviewers here ask for again and again?', 'Which file is the best example to copy for a new endpoint, component or job?')}

## Traps

${ask('Which part of the code looks wrong and is right, or looks safe and is not?')}
`);

  add('glossary.md', 'A word seems to mean something special here', [], `# Glossary

| Word | What it means here |
|---|---|
| TODO(kb): the words from the code and the product that a new person would misread | |
`);

  add('decisions/0001-keep-a-knowledge-base.md', '', [], `# 1. Keep the knowledge base in the repository

Date: ${new Date().toISOString().slice(0, 10)}

## Why this came up

People and AI coding agents both need to know how this project works. What they need was spread over chats, tickets and memory, where an agent cannot find it and nobody notices when it goes out of date.

## What was decided

The knowledge lives in this folder, next to the code, and changes in the same pull request as the code it describes. Each page names the files it describes, so a script can tell when it needs another look.

## What follows from it

- A change that makes a page untrue is not finished until the page is fixed.
- A decision is never rewritten. A newer one says which one it replaces.
`);

  return pages;
}

const INDEX = (name, rows) => `# Knowledge base

How ${name} works, for people and for AI coding agents. Open the one page you need.

| Page | Read it when |
|---|---|
${rows.join('\n')}
| [Decisions](decisions/) | You wonder why something is the way it is |

## How it stays true

- A page says how things are today. Plans belong in tickets.
- A page names the files it describes under \`sources\`, at its top. When they change, this names the page:

  \`\`\`bash
  node .harness/kb.mjs check
  \`\`\`

- After you have compared a page with its sources, and fixed it if needed:

  \`\`\`bash
  node .harness/kb.mjs mark <page>
  \`\`\`

- \`TODO(kb)\` marks a question the code could not answer. Answer it if you know, and never guess.
`;

const instructions = (kb) => `## Knowledge base

[${kb}/README.md](${kb}/README.md) is the map of how this project works. Before you change a part you do not know, read the map and the page it points to.

If your change makes a page untrue, fix that page in the same change. Then run \`node .harness/kb.mjs check\`, and \`node .harness/kb.mjs mark <page>\` for each page you compared with the code. The \`${KB_SKILL}\` skill explains how to write one.`;

export function setUpKnowledgeBase(changes, detected, kb) {
  const { root, manifest } = changes;
  changes.file('.harness/kb.mjs', ownTool('kb.mjs'), 'checker');
  addSkill(changes, KB_SKILL);

  const tree = readTree(root);
  const pages = pagesFor(tree, detected);
  const title = (text) => text.match(/^# (.+)$/m)[1];
  const rows = [...pages].filter(([, page]) => page.about).map(([file, { about, text }]) => `| [${title(text)}](${file}) | ${about} |`);
  changes.page(`${kb}/README.md`, INDEX(detected.name, rows), 'pages');
  for (const [file, { sources, text }] of pages) {
    const marked = sources.map((path) => ({ path, mark: fingerprint(tree, path, kb) }));
    changes.page(`${kb}/${file}`, `${marked.length ? `${frontMatter(marked)}\n` : ''}${text}`, 'pages');
  }

  addInstructions(changes, 'kb', instructions(kb), detected);
  manifest.kb = kb;
  manifest.version ||= version;
  return pages;
}
