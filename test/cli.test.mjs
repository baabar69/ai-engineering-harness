import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { commandTable, detect, keysUnder } from '../lib/detect.mjs';
import { WEB_APP, cli, read, repository, snapshot, write } from './helpers.mjs';

const commandsOf = (files) => commandTable(detect(repository(files))).split('\n').slice(2).map((row) => row.replace(/^\| | \|$/g, '').replaceAll('`', ''));

describe('finding the commands of a project', () => {
  const cases = {
    'npm': [{ 'package.json': { scripts: { test: 'jest', start: 'node .', lint: 'eslint' } } }, ['Install | npm install', 'Run it locally | npm start', 'Test | npm test', 'Lint | npm run lint']],
    'npm without real tests': [{ 'package.json': { scripts: { test: 'echo "Error: no test specified" && exit 1' } } }, ['Install | npm install']],
    'yarn with TypeScript': [{ 'package.json': { devDependencies: { typescript: '5' } }, 'tsconfig.json': '{}', 'yarn.lock': '' }, ['Install | yarn install', 'Check types | yarn tsc --noEmit']],
    'bun': [{ 'package.json': { scripts: { test: 'x' } }, 'bun.lock': '' }, ['Install | bun install', 'Test | bun run test']],
    'uv': [{ 'pyproject.toml': '[project]\nname = "x"\n[dependency-groups]\ndev = ["pytest", "ruff", "mypy"]\n', 'uv.lock': '' }, ['Install | uv sync', 'Test | uv run pytest', 'Lint | uv run ruff check .', 'Check types | uv run mypy .', 'Format | uv run ruff format .']],
    'pip and Django': [{ 'requirements.txt': 'Django==5.2\n', 'manage.py': '' }, ['Install | pip install -r requirements.txt', 'Run it locally | python manage.py runserver', 'Test | python manage.py test']],
    'Go with a Makefile': [{ 'go.mod': 'module example.com/x\n', Makefile: 'VERSION := 1\n.PHONY: test\ntest: build\n\tgo test\nrun:\n\tgo run .\n' }, ['Install | go mod download', 'Run it locally | make run', 'Build | go build ./...', 'Test | make test or go test ./...', 'Lint | go vet ./...', 'Format | gofmt -w .']],
    'Rust': [{ 'Cargo.toml': '[package]\nname = "x"\n' }, ['Build | cargo build', 'Test | cargo test', 'Lint | cargo clippy --all-targets', 'Format | cargo fmt']],
    'Rails': [{ Gemfile: 'gem "rails"\n', 'bin/rails': '', 'test/a_test.rb': '' }, ['Install | bundle install', 'Run it locally | bin/rails server', 'Test | bin/rails test']],
    'Gradle': [{ 'build.gradle.kts': '', gradlew: '' }, ['Build | ./gradlew build', 'Test | ./gradlew test']],
    '.NET': [{ 'App.sln': '' }, ['Install | dotnet restore', 'Build | dotnet build', 'Test | dotnet test', 'Format | dotnet format']],
    'two projects side by side': [{ 'web/package.json': { scripts: { test: 'x' } }, 'api/go.mod': 'module x\n' }, ['api/ | Install | go mod download', 'api/ | Build | go build ./...', 'api/ | Test | go test ./...', 'api/ | Lint | go vet ./...', 'api/ | Format | gofmt -w .', 'web/ | Install | npm install', 'web/ | Test | npm test']],
    'a workspace': [{ 'package.json': { workspaces: ['packages/*'], scripts: { test: 'x' } }, 'packages/a/package.json': { scripts: { test: 'y' } } }, ['Install | npm install', 'Test | npm test']],
  };
  for (const [name, [files, expected]] of Object.entries(cases)) test(name, () => assert.deepEqual(commandsOf(files), expected));

  test('nothing to find gives no table', () => assert.equal(commandTable(detect(repository({ 'notes.txt': 'x' }))), ''));
  test('name, description and frameworks', () => {
    const found = detect(repository(WEB_APP));
    assert.deepEqual([found.name, found.description, found.main.builtWith], ['shop', 'An online shop for second-hand books.', ['Next.js', 'React']]);
    const plain = detect(repository({ 'README.md': '# X\n\n[![b](https://x/y.svg)](https://x)\n\n<p>logo</p>\n\nThis tool **sorts** your [photos](https://x) by the place they were taken.\n' }));
    assert.equal(plain.description, 'This tool sorts your photos by the place they were taken.');
  });
  test('keys in YAML', () => assert.deepEqual(Object.keys(keysUnder(WEB_APP['docker-compose.yml'], 'services')), ['db', 'cache', 'worker']));
});

describe('init', () => {
  test('adds everything, and a second run changes nothing', () => {
    const root = repository(WEB_APP);
    const first = cli(root, 'init');
    assert.equal(first.status, 0, first.stderr);
    assert.match(first.stdout, /skills +9 added/);
    for (const folder of ['.claude/skills', '.agents/skills']) assert.equal(readdirSync(join(root, folder)).length, 9);
    assert.match(read(root, 'AGENTS.md'), /^# shop\n\nAn online shop for second-hand books\.\n\n/);
    assert.match(read(root, 'AGENTS.md'), /\| Test \| `pnpm test` \|/);
    assert.match(read(root, 'CLAUDE.md'), /^@AGENTS\.md$/m);
    assert.match(read(root, '.codex/agents/change-reviewer.toml'), /^name = "change_reviewer"\n/);
    assert.ok(!existsSync(join(root, 'docs/kb')), 'the knowledge base is optional');

    const before = snapshot(root);
    const second = cli(root, 'init');
    assert.match(second.stdout, /skills +9 unchanged/);
    assert.deepEqual(snapshot(root), before);
  });

  test('the installed hooks stop a call, also from a subfolder', () => {
    const root = repository(WEB_APP);
    cli(root, 'init');
    const input = JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'cat .env' }, cwd: root });
    const command = (path) => JSON.parse(read(root, path)).hooks.PreToolUse[0].hooks[0].command;
    const run = (text, cwd) => spawnSync(text, { shell: 'bash', cwd, input, encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: root } });
    assert.match(run(command('.claude/settings.json'), tmpdir()).stdout, /"permissionDecision":"deny"/);
    assert.match(run(command('.codex/hooks.json'), join(root, 'src/app')).stdout, /"permissionDecision":"deny"/);
  });

  test('keeps what was there, and remove puts everything back', () => {
    const settings = { permissions: { allow: ['Bash(ls:*)'] }, hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'mine.sh' }] }], Stop: [{ hooks: [{ type: 'command', command: 'bell' }] }] } };
    const root = repository({ ...WEB_APP, 'AGENTS.md': '# Ours\n\nUse tabs.\n', 'CLAUDE.md': 'Be kind.\n', '.claude/settings.json': `${JSON.stringify(settings, null, 4)}\n`, '.claude/skills/fix-bug/SKILL.md': 'our own skill\n' });
    const before = snapshot(root);
    const { stdout } = cli(root, 'init');
    assert.match(stdout, /\.claude\/skills\/fix-bug\/SKILL\.md: it was already here/);
    assert.equal(read(root, '.claude/skills/fix-bug/SKILL.md'), 'our own skill\n');
    assert.match(read(root, 'AGENTS.md'), /^# Ours\n\nUse tabs\.\n\n<!-- harness:main:start/);
    assert.match(read(root, 'CLAUDE.md'), /^Be kind\.\n\n/);
    const merged = JSON.parse(read(root, '.claude/settings.json'));
    assert.deepEqual([merged.permissions, merged.hooks.Stop, merged.hooks.PreToolUse[0], merged.hooks.PreToolUse.length], [settings.permissions, settings.hooks.Stop, settings.hooks.PreToolUse[0], 2]);
    assert.match(read(root, '.claude/settings.json'), /^ {4}"permissions"/m);

    assert.equal(cli(root, 'remove').status, 0);
    assert.deepEqual(snapshot(root), before);
  });

  test('remove leaves an empty project empty', () => {
    const root = repository();
    cli(root, 'init');
    cli(root, 'remove');
    assert.deepEqual(readdirSync(root), ['.git']);
  });

  test('never overwrites an edited file, never restores a deleted one, unless forced', () => {
    const root = repository(WEB_APP);
    cli(root, 'init');
    write(root, { '.claude/skills/fix-bug/SKILL.md': 'edited\n', 'AGENTS.md': read(root, 'AGENTS.md').replace('`pnpm test`', '`pnpm test --run`') });
    rmSync(join(root, '.agents/skills/speed-up'), { recursive: true });
    const { stdout } = cli(root, 'init');
    assert.match(stdout, /fix-bug\/SKILL\.md: you edited it/);
    assert.match(stdout, /speed-up\/SKILL\.md: you deleted it/);
    assert.match(stdout, /AGENTS\.md: you edited the harness section/);
    assert.equal(read(root, '.claude/skills/fix-bug/SKILL.md'), 'edited\n');
    assert.match(read(root, 'AGENTS.md'), /pnpm test --run/);
    assert.ok(!existsSync(join(root, '.agents/skills/speed-up')));
    cli(root, 'init', '--force');
    assert.match(read(root, '.claude/skills/fix-bug/SKILL.md'), /^---\nname: fix-bug/);
    assert.ok(existsSync(join(root, '.agents/skills/speed-up/SKILL.md')));
  });

  test('updates a file from an older version that nobody edited', () => {
    const root = repository(WEB_APP);
    cli(root, 'init');
    const manifest = JSON.parse(read(root, '.harness/manifest.json'));
    manifest.files['.claude/skills/fix-bug/SKILL.md'] = createHash('sha256').update('older\n').digest('hex').slice(0, 16);
    write(root, { '.claude/skills/fix-bug/SKILL.md': 'older\n', '.harness/manifest.json': manifest });
    assert.match(cli(root, 'init').stdout, /1 updated +fix-bug/);
    assert.match(read(root, '.claude/skills/fix-bug/SKILL.md'), /^---\nname: fix-bug/);
  });

  test('Windows line endings survive, and do not count as an edit', () => {
    const root = repository({ 'AGENTS.md': '# Ours\r\n\r\nText.\r\n' });
    cli(root, 'init');
    assert.ok(!/[^\r]\n/.test(read(root, 'AGENTS.md')));
    write(root, { '.claude/skills/fix-bug/SKILL.md': read(root, '.claude/skills/fix-bug/SKILL.md').replaceAll('\n', '\r\n') });
    assert.match(cli(root, 'init').stdout, /skills +9 unchanged/);
  });

  test('a CLAUDE.md that already points to AGENTS.md is left alone', () => {
    const linked = repository({ 'AGENTS.md': '# Ours\n' });
    symlinkSync('AGENTS.md', join(linked, 'CLAUDE.md'));
    cli(linked, 'init');
    assert.ok(!read(linked, 'AGENTS.md').includes('@AGENTS.md'));
    const imported = repository({ 'AGENTS.md': '# Ours\n', 'CLAUDE.md': '@AGENTS.md\n' });
    cli(imported, 'init');
    assert.equal(read(imported, 'CLAUDE.md'), '@AGENTS.md\n');
  });

  test('does not write through a link that leaves the repository', () => {
    const outside = mkdtempSync(join(tmpdir(), 'outside-'));
    const root = repository({ 'a.txt': 'a' });
    symlinkSync(outside, join(root, '.claude'));
    assert.match(cli(root, 'init').stdout, /outside this repository/);
    assert.deepEqual(readdirSync(outside), []);
    rmSync(outside, { recursive: true });
  });

  test('settings that are not valid JSON are left alone', () => {
    const root = repository({ '.claude/settings.json': '{ // comment\n}' });
    assert.match(cli(root, 'init').stdout, /settings\.json: it is not valid JSON/);
    assert.equal(read(root, '.claude/settings.json'), '{ // comment\n}');
  });

  test('a dry run writes nothing', () => {
    const root = repository(WEB_APP);
    const before = snapshot(root);
    assert.match(cli(root, 'init', '--dry-run').stdout, /dry run/);
    assert.match(cli(root, 'kb', '--dry-run').stdout, /dry run/);
    assert.deepEqual(snapshot(root), before);
  });

  test('refuses folders that are not a project', () => {
    const folder = mkdtempSync(join(tmpdir(), 'plain-'));
    assert.match(cli(folder, 'init').stderr, /not a git repository/);
    assert.deepEqual(readdirSync(folder), []);
    rmSync(folder, { recursive: true });
    assert.equal(cli(tmpdir(), 'init', '--dir', homedir()).status, 1);
    assert.match(cli(tmpdir(), 'init', '--dir', '/no/such/folder').stderr, /no folder/);
  });
});

describe('doctor and help', () => {
  test('before and after init', () => {
    const root = repository(WEB_APP);
    assert.match(cli(root, 'doctor').stdout, /not installed here/);
    cli(root, 'init');
    const { status, stdout } = cli(root, 'doctor');
    assert.equal(status, 0);
    assert.match(stdout, /ok +9 skills for Claude Code/);
    assert.match(stdout, /ok +the guard stops "cat \.env" in Claude Code \(tested just now\)/);
    assert.match(stdout, /ok +the guard stops "cat \.env" in Codex/);
    assert.match(stdout, /off +no knowledge base/);
  });
  test('notices a broken guard and ignored folders', () => {
    const root = repository({ '.gitignore': '.claude/\n' });
    cli(root, 'init');
    write(root, { '.harness/guard.mjs': '// nothing\n' });
    const { status, stdout } = cli(root, 'doctor');
    assert.equal(status, 1);
    assert.match(stdout, /fail +the guard did not stop/);
    assert.match(stdout, /\.claude\/skills is ignored by git/);
  });
  test('help, version and mistakes', () => {
    assert.match(cli(tmpdir(), '--help').stdout, /init +add the skills/);
    assert.match(cli(tmpdir(), '--version').stdout, /^\d+\.\d+\.\d+\n$/);
    assert.equal(cli(tmpdir(), 'install').status, 1);
  });
});

