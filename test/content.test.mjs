// Everything that people and agents read has to match what the code does.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, test } from 'node:test';
import { readFrontMatter, skillNames } from '../lib/install.mjs';
import { RULES, rulesTable } from '../tools/guard.mjs';
import { anchorsIn, linksIn } from '../tools/kb.mjs';
import { HOME, cli } from './helpers.mjs';

const text = (path) => readFileSync(join(HOME, path), 'utf8').replace(/\r\n/g, '\n');
const files = readdirSync(HOME, { recursive: true }).map((path) => path.replace(/\\/g, '/')).filter((path) => !/^(\.git|node_modules)(\/|$)/.test(path));
const pages = files.filter((path) => path.endsWith('.md') || path === 'llms.txt');
const agents = files.filter((path) => /^agents\/.+\.md$/.test(path));
const skills = skillNames();
const pkg = JSON.parse(text('package.json'));

describe('skills and reviewers follow the Agent Skills format', () => {
  for (const path of [...skills.map((name) => `skills/${name}/SKILL.md`), ...agents]) {
    test(path, () => {
      const { name, description, body } = readFrontMatter(text(path));
      assert.equal(name, path.startsWith('skills/') ? path.split('/')[1] : posix.basename(path, '.md'));
      assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
      assert.ok(name.length <= 64 && description.length >= 60 && description.length <= 1024);
      assert.doesNotMatch(description, /: |^["'[{&*!|>%@`]| #/, 'would need quotes in YAML');
      assert.ok(body.split(/\s+/).length <= 620, 'short enough to be read in full');
    });
  }

  test('each skill they mention exists', () => {
    const known = new Set([...skills, ...agents.map((path) => posix.basename(path, '.md'))]);
    for (const path of [...skills.map((name) => `skills/${name}/SKILL.md`), ...agents]) {
      for (const [, name] of text(path).matchAll(/`([a-z]+-[a-z]+(?:-[a-z]+)*)`/g)) assert.ok(known.has(name), `${path} mentions ${name}`);
    }
  });
});

describe('the documentation', () => {
  for (const page of pages) {
    test(`${page} has no broken links`, () => {
      for (const link of linksIn(text(page))) {
        const own = link.replace(/^https:\/\/github\.com\/baabar69\/ai-engineering-harness\/blob\/main\//, '/');
        if (/^[a-z]+:/i.test(own)) continue;
        const [path, anchor] = own.split('#');
        const target = !path ? page : path.startsWith('/') ? path.slice(1) : posix.join(posix.dirname(page), path);
        assert.ok(existsSync(join(HOME, target)), `${link} does not exist`);
        if (anchor) assert.ok(anchorsIn(text(target)).has(anchor), `${link} has no such heading`);
      }
    });
  }

  test('every command it shows is a real one', () => {
    const { stdout } = cli(HOME, '--help');
    for (const page of pages) {
      for (const [, command] of text(page).matchAll(/npx github:baabar69\/ai-engineering-harness ([a-z-]+)/g)) {
        assert.ok(new RegExp(`^ {2}${command}\\b`, 'm').test(stdout), `${page} shows "${command}"`);
      }
    }
  });

  test('the rules in the guide are the rules in the guard', () => {
    assert.ok(text('docs/guardrails.md').includes(rulesTable().trim()), 'copy the output of: node tools/guard.mjs --rules');
  });

  test('the README counts right and names every skill', () => {
    const readme = text('README.md');
    for (const part of [`${skills.length} skills`, `${agents.length} reviewers`, `${Object.keys(RULES).length} kinds`]) assert.ok(readme.includes(part), part);
    for (const name of skills) assert.ok(readme.includes(`(skills/${name}/SKILL.md)`), name);
  });
});

describe('the package', () => {
  test('its keywords and description fit what GitHub accepts', () => {
    assert.ok(pkg.keywords.length <= 20 && new Set(pkg.keywords).size === pkg.keywords.length);
    for (const topic of pkg.keywords) assert.match(topic, /^[a-z0-9][a-z0-9-]{0,49}$/);
    assert.ok(pkg.description.length <= 350);
  });

  test('one version everywhere', () => {
    assert.equal(JSON.parse(text('.claude-plugin/plugin.json')).version, pkg.version);
    assert.equal(text('CHANGELOG.md').match(/^## (\S+)/m)[1], pkg.version);
  });

  test('no dependencies, no network, and tools that work by themselves', () => {
    assert.ok(!pkg.dependencies && !pkg.devDependencies);
    for (const path of files.filter((file) => /^(bin|lib|tools)\/.+\.mjs$/.test(file))) {
      for (const [, from] of text(path).matchAll(/^import .* from '([^']+)'/gm)) {
        assert.ok(from.startsWith('node:') || (from.startsWith('.') && !path.startsWith('tools/')), `${path} imports ${from}`);
        assert.doesNotMatch(from, /^node:(https?|http2|net|tls|dgram|dns)/, path);
      }
      assert.doesNotMatch(text(path), /\bfetch\(/, path);
    }
  });
});
