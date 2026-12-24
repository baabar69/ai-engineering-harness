import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';

export const HOME = fileURLToPath(new URL('..', import.meta.url));
const made = [];
after(() => made.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

export const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });

export function write(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), typeof text === 'string' ? text : JSON.stringify(text, null, 2));
  }
}

export function repository(files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'harness-')));
  made.push(root);
  git(root, 'init', '-q');
  write(root, files);
  if (Object.keys(files).length) commit(root);
  return root;
}

export function commit(root, message = 'work') {
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', message, '--allow-empty', '--no-verify');
}

export function cli(root, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(HOME, 'bin/cli.mjs'), ...args], { cwd: root, encoding: 'utf8' });
  return { status, stdout, stderr };
}

export const read = (root, path) => readFileSync(join(root, path), 'utf8');

// Every file and its content, except git's own.
export function snapshot(root) {
  return Object.fromEntries(readdirSync(root, { recursive: true })
    .map((path) => path.replace(/\\/g, '/'))
    .filter((path) => !/^\.git(\/|$)/.test(path) && statSync(join(root, path)).isFile())
    .sort()
    .map((path) => [path, read(root, path)]));
}

// A web app with a database, as many teams have one.
export const WEB_APP = {
  'package.json': { name: 'shop', description: 'An online shop for second-hand books.', packageManager: 'pnpm@10.0.0', scripts: { dev: 'next dev', build: 'next build', test: 'vitest', lint: 'eslint .' }, dependencies: { next: '16.0.0', react: '19.0.0' }, devDependencies: { typescript: '5.9.0' } },
  'tsconfig.json': '{}',
  'eslint.config.mjs': 'export default [];\n',
  'README.md': '# Shop\n',
  '.gitignore': '.env\nnode_modules/\n',
  '.env.example': 'DATABASE_URL=postgres://localhost/shop\nSTRIPE_SECRET_KEY=value-that-must-not-leak\n',
  'docker-compose.yml': 'services:\n  db:\n    image: postgres:17\n    environment:\n      POSTGRES_PASSWORD: x\n  cache:\n    image: "redis:8-alpine"\n  worker:\n    build: .\nvolumes:\n  data:\n',
  'prisma/schema.prisma': 'model Book {\n  id Int @id\n}\n\nmodel Order {\n  id Int @id\n}\n',
  'prisma/migrations/1_init/migration.sql': 'create table book();\n',
  'src/app/page.tsx': 'export default () => process.env.NEXT_PUBLIC_NAME;\n',
  'src/app/books/[slug]/page.tsx': 'export default () => null;\n',
  'src/server/pay.ts': 'const key = process.env.STRIPE_SECRET_KEY;\nconst mode = process.env["PAY_MODE"];\nexport { key, mode };\n',
  'test/pay.test.ts': 'test("x", () => {});\n',
  '.github/workflows/ci.yml': 'name: Checks\non:\n  push:\n    branches: [main]\n  pull_request:\njobs: {}\n',
};

// Runs the copy that was installed in the repository, from somewhere else.
export const kb = (root, ...args) => spawnSync(process.execPath, [join(root, '.harness/kb.mjs'), ...args], { cwd: tmpdir(), encoding: 'utf8' });
export const ready = (files = WEB_APP) => {
  const root = repository(files);
  const { status, stdout, stderr } = cli(root, 'kb');
  assert.equal(status, 0, stderr);
  return { root, stdout };
};
export const problems = (root) => kb(root, 'check').stdout.split('\n').filter((line) => /^ {2}(broken|lost|stale)/.test(line)).map((line) => line.trim().replace(/\s+/g, ' '));
