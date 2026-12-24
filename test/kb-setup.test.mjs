import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { WEB_APP, cli, problems, read, ready, repository, snapshot, write } from './helpers.mjs';

describe('setting up a knowledge base', () => {
  test('fills the pages with facts from the repository', () => {
    const { root, stdout } = ready();
    assert.match(stdout, /pages +10 added/);
    assert.match(read(root, 'docs/kb/overview.md'), /An online shop for second-hand books\./);
    assert.match(read(root, 'docs/kb/architecture.md'), /\| The root folder \| TypeScript \(pnpm\) \| Next\.js, React \|/);
    assert.match(read(root, 'docs/kb/architecture.md'), /\| worker \| built here \|/);
    assert.match(read(root, 'docs/kb/data.md'), /\| PostgreSQL \| db \| `docker-compose\.yml` \|\n\| Redis \| cache \|/);
    assert.match(read(root, 'docs/kb/data.md'), /2 models: `Book`, `Order`/);
    assert.match(read(root, 'docs/kb/data.md'), /`prisma\/migrations\/`: migrations/);
    assert.match(read(root, 'docs/kb/operations.md'), /\| Checks \| push, pull request \| `\.github\/workflows\/ci\.yml` \|/);
    assert.match(read(root, 'docs/kb/conventions.md'), /`eslint\.config\.mjs`: ESLint rules/);
    assert.match(read(root, 'docs/kb/codebase.md'), /\| `src\/server\/` \| 1 \| `\.ts` \|/);
    assert.match(read(root, 'AGENTS.md'), /\[docs\/kb\/README\.md\]/);
    assert.ok(existsSync(join(root, '.claude/skills/knowledge-base/SKILL.md')));
    assert.ok(!existsSync(join(root, '.claude/skills/fix-bug')), 'works without init');
  });

  test('lists the names of variables and never a value', () => {
    const { root } = ready();
    const page = read(root, 'docs/kb/configuration.md');
    assert.match(page, /\| `STRIPE_SECRET_KEY` \| `src\/server\/pay\.ts` \| yes \| yes \|/);
    assert.match(page, /\| `PAY_MODE` \| `src\/server\/pay\.ts` \| no \| no \|/);
    assert.ok(!Object.values(snapshot(join(root, 'docs'))).join('').includes('value-that-must-not-leak'));
  });

  test('copes with a file that is deleted but still known to git', () => {
    const root = repository(WEB_APP);
    for (const path of ['docker-compose.yml', 'prisma/schema.prisma', '.github/workflows/ci.yml']) rmSync(join(root, path));
    assert.equal(cli(root, 'kb').status, 0);
    assert.deepEqual(problems(root), []);
  });

  test('makes no page about something the project does not have', () => {
    const { root } = ready({ 'main.go': 'package main\n', 'go.mod': 'module x\n' });
    for (const page of ['data', 'configuration', 'operations']) assert.ok(!existsSync(join(root, `docs/kb/${page}.md`)), page);
    assert.deepEqual(problems(root), []);
  });

  test('a second run leaves the pages alone', () => {
    const { root } = ready();
    write(root, { 'docs/kb/overview.md': '# Overview\n\nWritten by us.\n' });
    const before = snapshot(root);
    cli(root, 'kb');
    assert.deepEqual(snapshot(root), before);
  });

  test('works together with init, in any order, and survives remove', () => {
    const { root } = ready();
    cli(root, 'init');
    const text = read(root, 'AGENTS.md');
    assert.ok(text.includes('## Knowledge base') && text.includes('## Commands'));
    cli(root, 'remove');
    assert.ok(existsSync(join(root, 'docs/kb/overview.md')));
    assert.ok(!existsSync(join(root, '.harness')) && !existsSync(join(root, 'AGENTS.md')));
  });

  test('can live in another folder, but not outside the repository', () => {
    const root = repository(WEB_APP);
    cli(root, 'kb', '--path', 'wiki/how it works');
    assert.ok(existsSync(join(root, 'wiki/how it works/README.md')));
    assert.deepEqual(problems(root), []);
    assert.equal(cli(root, 'kb', '--path', '../x').status, 1);
  });
});
