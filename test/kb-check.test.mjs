import assert from 'node:assert/strict';
import { renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { linksIn, sourcesOf } from '../tools/kb.mjs';
import { WEB_APP, cli, commit, git, kb, problems, read, ready, repository, write } from './helpers.mjs';

describe('checking a knowledge base', () => {
  test('a new knowledge base has questions and no problems', () => {
    const { root } = ready();
    assert.deepEqual(problems(root), []);
    const { status, stdout } = kb(root, 'check');
    assert.equal(status, 0);
    assert.match(stdout, /overview\.md: 3 questions to answer/);
    assert.equal(kb(root, 'check', '--strict').status, 1);
    assert.match(cli(root, 'kb', 'check').stdout, /10 pages/);
  });

  test('notices when the files behind a page change, and forgets it once the page is marked', () => {
    const { root } = ready();
    commit(root);
    write(root, { 'prisma/schema.prisma': 'model Book {}\n' });
    const stale = ['stale data.md: prisma/schema.prisma has changed since this page was checked'];
    assert.deepEqual(problems(root), stale, 'before a commit');
    commit(root);
    assert.deepEqual(problems(root), stale, 'after a commit');
    assert.equal(kb(root, 'check').status, 0);
    assert.equal(kb(root, 'mark', 'data').stdout, 'marked data.md\n');
    assert.deepEqual(problems(root), []);
    commit(root);
    assert.deepEqual(problems(root), [], 'committing does not disturb the mark');
  });

  test('counts new and deleted files in a folder', () => {
    const { root } = ready();
    commit(root);
    write(root, { 'prisma/migrations/2_next/migration.sql': 'x' });
    assert.deepEqual(problems(root), ['stale data.md: prisma/migrations/ has changed since this page was checked']);
    kb(root, 'mark', '--all');
    git(root, 'add', '-A');
    assert.deepEqual(problems(root), [], 'the same before and after git add');
    rmSync(join(root, 'prisma/migrations'), { recursive: true });
    assert.deepEqual(problems(root), ['broken data.md: mentions prisma/migrations/, which does not exist', 'stale data.md: describes prisma/migrations/, which does not exist']);
  });

  test('finds broken links, headings, mentions and lost pages', () => {
    const { root } = ready();
    write(root, {
      'docs/kb/overview.md': '# Overview\n\n[a](nope.md) [b](architecture.md#the-parts) [c](architecture.md#nope) [d](../../src/server/pay.ts) [e](https://example.com/x) [f](#overview)\n\nSee `src/server/pay.ts:12`, `src/gone.ts`, `src/app/books/[slug]/page.tsx`, `application/json` and `origin/main`.\n\n```\n[g](not-a-link.md)\n```\n',
      'docs/kb/lonely.md': '# Lonely\n',
    });
    assert.deepEqual(problems(root), ['broken overview.md: links to nope.md, which does not exist', 'broken overview.md: links to architecture.md#nope, but there is no such heading', 'broken overview.md: mentions src/gone.ts, which does not exist', 'lost lonely.md: cannot be reached from README.md']);
    assert.equal(kb(root, 'check').status, 1);
  });

  test('capital letters matter, as they do on GitHub', () => {
    const { root } = ready();
    write(root, { 'docs/kb/overview.md': '# Overview\n\n[x](Architecture.md)\n' });
    assert.deepEqual(problems(root), ['broken overview.md: links to Architecture.md, which does not exist']);
  });

  test('the map notices folders that appear and disappear', () => {
    const { root } = ready();
    write(root, { 'billing/a.ts': 'x' });
    renameSync(join(root, 'test'), join(root, 'checks'));
    commit(root);
    assert.deepEqual(problems(root), ['broken codebase.md: lists test/, which does not exist', 'stale codebase.md: says nothing about billing/', 'stale codebase.md: says nothing about checks/']);
  });

  test('sources can have spaces and brackets, and be written as a plain list', () => {
    const { root } = ready();
    write(root, { 'src/odd [name]/a b.ts': 'x', 'docs/kb/overview.md': '---\ntitle: Kept\nsources:\n  - src/odd [name]/\n  - src/server/pay.ts\nowner: me\n---\n\n# Overview\n' });
    assert.equal(problems(root).length, 2);
    kb(root, 'mark', 'docs/kb/overview.md');
    assert.deepEqual(problems(root), []);
    assert.match(read(root, 'docs/kb/overview.md'), /^---\ntitle: Kept\nsources:\n  src\/odd \[name\]\/: [0-9a-f]{12}\n  src\/server\/pay\.ts: [0-9a-f]{12}\nowner: me\n---\n\n# Overview\n$/);
    write(root, { 'src/odd [name]/a b.ts': 'y' });
    assert.deepEqual(problems(root), ['stale overview.md: src/odd [name]/ has changed since this page was checked']);
  });

  test('mistakes are explained', () => {
    const { root } = ready();
    assert.match(kb(root, 'mark', 'nothing.md').stderr, /no such page: nothing\.md/);
    assert.match(kb(root, 'mark', 'glossary').stdout, /names no sources/);
    assert.equal(kb(root).status, 2);
    assert.match(cli(repository(WEB_APP), 'kb', 'check').stderr, /There is no knowledge base in docs\/kb yet/);
  });
});

test('reading links and sources', () => {
  assert.deepEqual(linksIn('[a](b.md) ![c](d.png "title") [e](<f.md>) [g](app/(shop)/page.tsx) `[h](i)`\n\n[j]: k.md\n'), ['b.md', 'd.png', 'f.md', 'app/(shop)/page.tsx', 'k.md']);
  assert.deepEqual(sourcesOf('---\nsources:\n  a/: 0123456789ab\n  b.yml:\n---\n# X\n'), [{ path: 'a/', mark: '0123456789ab' }, { path: 'b.yml', mark: '' }]);
  assert.deepEqual(sourcesOf('# No front matter\n'), []);
});
