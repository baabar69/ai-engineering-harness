# AI Engineering Harness

Adds skills, a guard and a knowledge base for AI coding agents to any git repository.

## Commands

| To | Run |
|---|---|
| Test | `npm test` |
| Test one file | `node --test test/guard.test.mjs` |
| Try it on a repository | `node bin/cli.mjs init --dir <path> --dry-run` |

There is nothing to install or build.

## Where things are

| Path | What it is |
|---|---|
| `bin/cli.mjs` | Reads the command line |
| `lib/detect.mjs` | Works out how a project is installed, tested and linted |
| `lib/install.mjs` | What `init`, `doctor` and `remove` do |
| `lib/files.mjs` | Writes into someone else's repository without losing their work |
| `lib/kb-setup.mjs` | Writes the first pages of a knowledge base |
| `tools/` | The two scripts that are copied into a project |
| `skills/`, `agents/` | What agents read. Copied into a project as they are |
| `.claude-plugin/`, `hooks/` | The same skills, reviewers and guard as a Claude Code plugin |
| `_config.yml`, `_layouts/` | The website, built from the README, `docs/` and `skills/` |

## Rules

1. No dependencies and no network calls. Use what Node 22 has built in.
2. The scripts in `tools/` import nothing from this repository, because each one is copied by itself.
3. Never overwrite or delete what a person wrote. Everything that is written into a project goes through `lib/files.mjs`.
4. A guard rule needs tests for what it stops, and for the everyday commands it must let through. People switch off a guard that gets in the way.
5. After changing a rule, copy the output of `node tools/guard.mjs --rules` into `docs/guardrails.md`. A test compares the two.
6. Write short, plain sentences. Say what something does, and also what it does not do.
