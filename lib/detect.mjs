// Works out what a repository is built with and which commands run it, from its own files.
// A command is only listed when a file in the repository supports it. Nothing is guessed.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

export const KINDS = {
  install: 'Install',
  dev: 'Run it locally',
  build: 'Build',
  test: 'Test',
  lint: 'Lint',
  typecheck: 'Check types',
  format: 'Format',
};

// What teams call their scripts and targets, most common first.
const SCRIPT_NAMES = {
  dev: ['dev', 'start:dev', 'develop', 'start', 'serve', 'run'],
  build: ['build'],
  test: ['test', 'tests', 'test:unit', 'test-unit'],
  lint: ['lint'],
  typecheck: ['typecheck', 'type-check', 'check-types', 'types'],
  format: ['format', 'fmt', 'prettier'],
};

const PACKAGES = {
  next: 'Next.js', nuxt: 'Nuxt', astro: 'Astro', '@sveltejs/kit': 'SvelteKit', '@remix-run/react': 'Remix', gatsby: 'Gatsby',
  expo: 'Expo', 'react-native': 'React Native', electron: 'Electron', react: 'React', vue: 'Vue', svelte: 'Svelte', '@angular/core': 'Angular',
  '@nestjs/core': 'NestJS', express: 'Express', fastify: 'Fastify', hono: 'Hono', koa: 'Koa',
};

const MENTIONS = [
  [['pyproject.toml', 'requirements.txt', 'Pipfile'], { django: 'Django', flask: 'Flask', fastapi: 'FastAPI', celery: 'Celery', streamlit: 'Streamlit', torch: 'PyTorch' }],
  [['Gemfile'], { rails: 'Rails', sinatra: 'Sinatra', sidekiq: 'Sidekiq' }],
  [['composer.json'], { 'laravel/framework': 'Laravel', 'symfony/framework-bundle': 'Symfony' }],
  [['go.mod'], { 'gin-gonic/gin': 'Gin', 'labstack/echo': 'Echo', 'gofiber/fiber': 'Fiber' }],
  [['Cargo.toml'], { axum: 'Axum', 'actix-web': 'Actix Web', rocket: 'Rocket', tauri: 'Tauri' }],
  [['pom.xml', 'build.gradle', 'build.gradle.kts'], { 'spring-boot': 'Spring Boot', quarkus: 'Quarkus', 'com.android.application': 'Android' }],
  [['mix.exs'], { phoenix: 'Phoenix' }],
];

const SKIP = /^(\..*|node_modules|vendor|dist|build|out|target|coverage|docs?|examples?|samples?|tests?|fixtures|e2e|scripts|tools|public|static|assets)$/i;
const GROUPS = /^(apps|packages|services|projects|modules|libs|crates|cmd)$/i;

// The keys one level below `parent:` in a YAML file, with the text under each.
export function keysUnder(yaml, parent) {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^${parent}:\\s*(#.*)?$`).test(line));
  const found = {};
  let key;
  let indent;
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const depth = line.match(/^ */)[0].length;
    if (!depth) break;
    indent ??= depth;
    if (depth === indent) {
      key = line.trim().match(/^["']?([\w.:-]+?)["']?\s*:/)?.[1];
      if (key) found[key] = '';
    } else if (key) found[key] += `${line.trim()}\n`;
  }
  return found;
}

function project(root, dir, managerAbove) {
  const folder = join(root, dir);
  const files = new Set(readdirSync(folder));
  const has = (...names) => names.find((name) => files.has(name));
  const ends = (...endings) => [...files].find((name) => endings.some((ending) => name.endsWith(ending)));
  const read = (name) => (files.has(name) ? readFileSync(join(folder, name), 'utf8') : '');
  const json = (name) => {
    try {
      return JSON.parse(read(name));
    } catch {
      return null;
    }
  };

  const stacks = [];
  const builtWith = new Set();
  const commands = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, []]));
  const use = (stack, found) => {
    if (stack) stacks.push(stack);
    for (const [kind, run] of Object.entries(found)) if (run) commands[kind].push(run);
  };
  const fromNames = (names, run) => Object.fromEntries(Object.entries(SCRIPT_NAMES).map(([kind, wanted]) => {
    const name = wanted.find((candidate) => names.includes(candidate));
    return [kind, name && run(name)];
  }));

  // Task runners come first: a team that wrote one means people to use it.
  const make = read(has('Makefile', 'makefile', 'GNUmakefile'));
  if (make) {
    const targets = [...make.matchAll(/^([a-zA-Z][\w-]*)\s*:(?!=)/gm)].map((found) => found[1]);
    const setup = ['install', 'setup', 'bootstrap'].find((name) => targets.includes(name));
    use('', { ...fromNames(targets, (name) => `make ${name}`), install: setup && `make ${setup}` });
  }
  const just = read(has('justfile', 'Justfile', '.justfile'));
  if (just) use('', fromNames([...just.matchAll(/^([a-zA-Z][\w-]*)[^:=\n]*:(?!=)/gm)].map((found) => found[1]), (name) => `just ${name}`));
  const task = read(has('Taskfile.yml', 'Taskfile.yaml'));
  if (task) use('', fromNames(Object.keys(keysUnder(task, 'tasks')), (name) => `task ${name}`));

  const pkg = json('package.json');
  let manager = managerAbove;
  if (pkg) {
    const locked = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lock', 'bun.lockb') ? 'bun' : has('package-lock.json') ? 'npm' : '';
    manager = (pkg.packageManager ?? '').split('@')[0] || locked || managerAbove || 'npm';
    const run = (name) => (manager === 'npm' ? (['test', 'start'].includes(name) ? `npm ${name}` : `npm run ${name}`) : manager === 'bun' ? `bun run ${name}` : `${manager} ${name}`);
    const scripts = Object.entries(pkg.scripts ?? {}).filter(([, script]) => !/no test specified/.test(script)).map(([name]) => name);
    const packages = { ...pkg.dependencies, ...pkg.devDependencies };
    const found = fromNames(scripts, run);
    if (packages.typescript && has('tsconfig.json')) found.typecheck ??= `${{ npm: 'npx', pnpm: 'pnpm exec', yarn: 'yarn', bun: 'bunx' }[manager]} tsc --noEmit`;
    use(`${packages.typescript ? 'TypeScript' : 'JavaScript'} (${manager})`, { install: `${manager} install`, ...found });
    for (const [name, label] of Object.entries(PACKAGES)) if (packages[name]) builtWith.add(label);
  } else if (has('deno.json', 'deno.jsonc')) use('Deno', { test: 'deno test', lint: 'deno lint', format: 'deno fmt' });

  if (has('pyproject.toml', 'requirements.txt', 'setup.py', 'Pipfile')) {
    const text = ['pyproject.toml', 'requirements.txt', 'requirements-dev.txt', 'Pipfile', 'setup.cfg', 'tox.ini'].map(read).join('\n');
    const [tool, install, prefix] = has('uv.lock') ? ['uv', 'uv sync', 'uv run ']
      : has('poetry.lock') || /^\[tool\.poetry\]/m.test(text) ? ['Poetry', 'poetry install', 'poetry run ']
        : has('pdm.lock') ? ['PDM', 'pdm install', 'pdm run ']
          : has('Pipfile') ? ['Pipenv', 'pipenv install --dev', 'pipenv run ']
            : ['pip', has('requirements.txt') ? 'pip install -r requirements.txt' : 'pip install -e .', ''];
    use(`Python (${tool})`, {
      install,
      dev: has('manage.py') && `${prefix}python manage.py runserver`,
      test: /pytest/.test(text) || has('pytest.ini', 'conftest.py') ? `${prefix}pytest` : has('manage.py') && `${prefix}python manage.py test`,
      lint: /\bruff\b/.test(text) || has('ruff.toml', '.ruff.toml') ? `${prefix}ruff check .` : /\bflake8\b/.test(text) && `${prefix}flake8`,
      typecheck: /\bmypy\b/.test(text) || has('mypy.ini') ? `${prefix}mypy .` : has('pyrightconfig.json') && `${prefix}pyright`,
      format: /\bruff\b/.test(text) || has('ruff.toml', '.ruff.toml') ? `${prefix}ruff format .` : /\bblack\b/.test(text) && `${prefix}black .`,
    });
  }
  if (has('go.mod')) use('Go', { install: 'go mod download', build: 'go build ./...', test: 'go test ./...', lint: has('.golangci.yml', '.golangci.yaml', '.golangci.toml') ? 'golangci-lint run' : 'go vet ./...', format: 'gofmt -w .' });
  if (has('Cargo.toml')) use('Rust (Cargo)', { build: 'cargo build', test: 'cargo test', lint: 'cargo clippy --all-targets', format: 'cargo fmt' });
  if (has('build.gradle', 'build.gradle.kts', 'settings.gradle', 'settings.gradle.kts')) {
    const gradle = has('gradlew') ? './gradlew' : 'gradle';
    use('JVM (Gradle)', { build: `${gradle} build`, test: `${gradle} test` });
  }
  if (has('pom.xml')) {
    const maven = has('mvnw') ? './mvnw' : 'mvn';
    use('JVM (Maven)', { build: `${maven} package`, test: `${maven} test` });
  }
  if (ends('.sln', '.slnx', '.csproj', '.fsproj')) use('.NET', { install: 'dotnet restore', build: 'dotnet build', test: 'dotnet test', format: 'dotnet format' });
  if (has('Gemfile')) {
    const rails = existsSync(join(folder, 'bin/rails'));
    use('Ruby (Bundler)', {
      install: 'bundle install',
      dev: existsSync(join(folder, 'bin/dev')) ? 'bin/dev' : rails && 'bin/rails server',
      test: has('spec', '.rspec') ? 'bundle exec rspec' : rails ? 'bin/rails test' : has('Rakefile') && has('test') && 'bundle exec rake test',
      lint: has('.rubocop.yml') && 'bundle exec rubocop',
    });
  }
  if (has('composer.json')) {
    const scripts = Object.keys(json('composer.json')?.scripts ?? {});
    const found = fromNames(scripts, (name) => `composer ${name}`);
    use('PHP (Composer)', { install: 'composer install', ...found, dev: found.dev ?? (has('artisan') && 'php artisan serve'), test: found.test ?? (has('artisan') ? 'php artisan test' : has('phpunit.xml', 'phpunit.xml.dist') && 'vendor/bin/phpunit') });
  }
  if (has('mix.exs')) use('Elixir (Mix)', { install: 'mix deps.get', build: 'mix compile', test: 'mix test', lint: has('.credo.exs') && 'mix credo', format: 'mix format' });
  if (has('pubspec.yaml')) {
    const tool = /^\s*flutter:/m.test(read('pubspec.yaml')) ? 'flutter' : 'dart';
    use(tool === 'flutter' ? 'Flutter' : 'Dart', { install: `${tool} pub get`, test: `${tool} test`, lint: `${tool} analyze`, format: 'dart format .' });
  }
  if (has('Package.swift')) use('Swift', { build: 'swift build', test: 'swift test' });
  if (has('CMakeLists.txt')) use('C or C++ (CMake)', { build: 'cmake -B build && cmake --build build', test: 'ctest --test-dir build' });
  if (ends('.tf')) use('Terraform', { install: 'terraform init', lint: 'terraform validate', format: 'terraform fmt -recursive' });

  for (const [names, words] of MENTIONS) {
    const text = names.map(read).join('\n');
    for (const [word, label] of Object.entries(words)) if (new RegExp(`(?<![\\w-])${word}(?![\\w-])`, 'i').test(text)) builtWith.add(label);
  }

  const workspace = Boolean(has('pnpm-workspace.yaml', 'turbo.json', 'nx.json', 'lerna.json', 'go.work') || pkg?.workspaces || /^\[workspace\]/m.test(read('Cargo.toml')));
  return { dir, stacks, builtWith: [...builtWith], commands, workspace, manager, pkg, read };
}

function folders(root, dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => (dir === '.' ? entry.name : `${dir}/${entry.name}`));
}

// The first real sentence of a README, without badges, images and headings.
function introduction(readme) {
  const paragraphs = readme.replace(/<!--[\s\S]*?-->/g, '').replace(/^```[\s\S]*?^```/gm, '').split(/\r?\n\s*\r?\n/).map((part) => part.trim());
  const found = paragraphs.find((part) => part.length > 30 && !/^(#|<|\||[-*] |\d+\. |>|=|!\[|\[!|\[.*\]\(.*\)$)/.test(part));
  const plain = (found ?? '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ');
  return plain.length > 300 ? `${plain.slice(0, 300).replace(/[^.!?]*$/, '') || `${plain.slice(0, 297)}...`}`.trim() : plain;
}

export function detect(root) {
  const main = project(root, '.');
  const inside = folders(root, '.').filter((dir) => !SKIP.test(dir));
  const candidates = [...inside.filter((dir) => !GROUPS.test(dir)), ...inside.filter((dir) => GROUPS.test(dir)).flatMap((dir) => folders(root, dir))];
  const parts = candidates.map((dir) => project(root, dir, main.manager)).filter((part) => part.stacks.length).slice(0, 20);
  const readme = readdirSync(root).find((name) => /^readme(\.md|\.markdown|\.rst|\.txt)?$/i.test(name));
  const field = (file, name) => main.read(file).match(new RegExp(`^${name}\\s*=\\s*["'](.+?)["']`, 'm'))?.[1];
  const name = main.pkg?.name ?? field('pyproject.toml', 'name') ?? field('Cargo.toml', 'name') ?? main.read('go.mod').match(/^module\s+(\S+)/m)?.[1].split('/').pop() ?? basename(resolve(root));
  const description = main.pkg?.description || field('pyproject.toml', 'description') || field('Cargo.toml', 'description') || (readme ? introduction(main.read(readme)) : '');
  return { name, description, main, parts };
}

// The commands worth telling an agent about. In a workspace the root commands cover the parts.
export function commandTable({ main, parts }) {
  const shown = [main, ...(main.workspace ? [] : parts.slice(0, 6))].filter((part) => Object.values(part.commands).some((runs) => runs.length));
  if (!shown.length) return '';
  const where = shown.length > 1 || shown[0].dir !== '.';
  const rows = shown.flatMap((part) => Object.entries(KINDS).filter(([kind]) => part.commands[kind].length).map(([kind, label]) => {
    const runs = part.commands[kind].map((run) => `\`${run.replaceAll('|', '\\|')}\``).join(' or ');
    return `| ${where ? `${part.dir === '.' ? 'root' : `\`${part.dir}/\``} | ` : ''}${label} | ${runs} |`;
  }));
  return [`| ${where ? 'In | ' : ''}To | Run |`, `|${where ? '---|' : ''}---|---|`, ...rows].join('\n');
}
