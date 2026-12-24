# AI Engineering Harness

[![Tests](https://github.com/baabar69/ai-engineering-harness/actions/workflows/test.yml/badge.svg)](https://github.com/baabar69/ai-engineering-harness/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-e9551b.svg)](https://github.com/baabar69/ai-engineering-harness/blob/main/LICENSE)

AI Engineering Harness gives AI coding agents what a good team gives a new engineer: ways of working, limits, and a place to look things up. One command adds it to any git repository. It works with Claude Code, Codex, GitHub Copilot, Cursor and other agents that read `AGENTS.md`.

```bash
npx github:baabar69/ai-engineering-harness init
```

It runs on Linux, macOS and Windows, and needs Node 22 or newer and git. There is no account, no API key and no dependency. Everything it adds is a plain file that you can read, change and delete.

- [What you get](#what-you-get)
- [Install it](#install-it)
- [What the guard stops](#what-the-guard-stops)
- [Set up a knowledge base](#set-up-a-knowledge-base)
- [The skills](#the-skills)
- [Which AI coding agents it works with](#which-ai-coding-agents-it-works-with)
- [All commands](#all-commands)
- [Questions](#questions)

## What you get

| Part | What it does | Where it goes |
|---|---|---|
| **10 skills** | Steps for planning, building, fixing, refactoring, migrating, upgrading, speeding up, reviewing and shipping a change, and for looking after a knowledge base | `.claude/skills`, `.agents/skills` |
| **2 reviewers** | Subagents that judge a change they did not write: one looks for mistakes, the other for ways to attack it | `.claude/agents`, `.codex/agents` |
| **A guard** | Runs before the agent uses the shell or touches a file, and stops or asks about 15 kinds of risky calls | `.harness/guard.mjs` |
| **Instructions** | The commands that install, test and lint your project, read from your own files, and six rules for working in it | `AGENTS.md`, `CLAUDE.md` |
| **A knowledge base** (optional) | Pages on how your project works, with a check that finds the ones that are out of date | `docs/kb` |

## Install it

Run the command above in your repository. Add `--dry-run` to see first what it would do. In a clone of Express it prints:

```text
Harness 0.1.0 in ~/code/express

  skills        9 added       build-change, fix-bug, migrate-safely, plan-change, refactor-safely, review-change, ship-change, speed-up, upgrade-dependency
  reviewers     2 added       change-reviewer, security-reviewer
  guard         3 added       .harness/guard.mjs, .claude/settings.json, .codex/hooks.json
  instructions  2 added       AGENTS.md, CLAUDE.md
```

Commit the new files, and your whole team has them. Then ask your agent for work as usual.

### As a Claude Code plugin

The plugin brings the skills, the reviewers and the guard to every project you open, and adds nothing to your repositories:

```bash
claude plugin marketplace add baabar69/ai-engineering-harness
claude plugin install engineering-harness@ai-engineering-harness
```

## What the guard stops

Agents are right most of the time. The guard is for the other times:

| The agent runs | The guard |
|---|---|
| `cat .env` | Denies it, and says how to list the names of the variables without their values |
| `git commit`, with an API key in it | Denies it |
| `git push --force` | Asks you |
| `git reset --hard`, with uncommitted work | Asks you |
| `psql -c "DELETE FROM users"` | Asks you |
| `npm test`, `git push`, `rm -rf node_modules` | Says nothing |

It is a seat belt and not a sandbox: it reads commands, and cannot see what a script does. The guide has [all the rules, the settings and the limits](docs/guardrails.md).

## Set up a knowledge base

```bash
npx github:baabar69/ai-engineering-harness kb
```

This writes a first set of pages from what your repository already shows: its parts, folders, services, data models, environment variables (names only), workflows and linters. What the files cannot say becomes a question. Your agent answers what it can find, and asks you the rest.

Docs go out of date because nobody notices. Here each page names the files it describes, so one command finds the pages that need another look:

```text
$ node .harness/kb.mjs check
  broken     overview.md: mentions lib/utils.js, which does not exist
  stale      operations.md: .github/workflows/ has changed since this page was checked

9 pages: 1 broken, 1 stale
```

The guide explains [how the knowledge base works, and what it cannot do](docs/knowledge-base.md).

## The skills

Your agent picks the one that fits the task. You can also name one: `/fix-bug` in Claude Code, `$fix-bug` in Codex.

| Skill | Use it to |
|---|---|
| [plan-change](skills/plan-change/SKILL.md) | Turn a request into a short plan, with checks that prove when it is done |
| [build-change](skills/build-change/SKILL.md) | Write the code in small steps, each proven by a test that failed first |
| [fix-bug](skills/fix-bug/SKILL.md) | Find the real cause, prove it, and fix it there |
| [refactor-safely](skills/refactor-safely/SKILL.md) | Restructure code without changing what it does |
| [migrate-safely](skills/migrate-safely/SKILL.md) | Change a database, an API or a format in use, without downtime or lost data |
| [upgrade-dependency](skills/upgrade-dependency/SKILL.md) | Add a library, or move to a new version, without surprises |
| [speed-up](skills/speed-up/SKILL.md) | Make something faster or cheaper, by measuring first |
| [review-change](skills/review-change/SKILL.md) | Review a change with fresh eyes, and proof for every finding |
| [ship-change](skills/ship-change/SKILL.md) | Get finished work to a clean commit and a pull request that is easy to review |
| [knowledge-base](skills/knowledge-base/SKILL.md) | Fill in and look after the knowledge base |

They work for any language and any kind of product, and each one is short enough to read in two or three minutes.

## Which AI coding agents it works with

| Agent | Instructions | Skills | Reviewers | Guard |
|---|---|---|---|---|
| Claude Code | Yes | Yes | Yes | Yes |
| Codex | Yes | Yes | Yes | Yes, once you trust it with `/hooks` |
| GitHub Copilot, Cursor, Google Antigravity | Yes | Yes | No | No |
| Gemini CLI | After one setting | Yes | No | No |
| Others that read `AGENTS.md` | Yes | Some | No | No |

The guide lists [which files each agent reads, and what has been tried](docs/agents.md).

## All commands

Each one starts with `npx github:baabar69/ai-engineering-harness`.

| Command | What it does |
|---|---|
| `init` | Adds everything except the knowledge base. Run it again to update |
| `kb` | Sets up the knowledge base |
| `kb check` | Finds pages that are broken, lost, out of date or unfinished |
| `kb mark <page>` | Records that you compared a page with the files it describes |
| `doctor` | Shows what is installed, and tests the guard |
| `remove` | Takes everything out again, except the knowledge base |

`--dir <path>` works on another folder, `--dry-run` writes nothing, and `--force` puts back harness files that you edited or deleted.

## Questions

### What is an engineering harness?

It is everything around an AI coding agent that is not the model: the instructions it reads, the steps it follows, the tools it may use and the checks that stop it. A better model makes an agent more capable. A harness makes it work the way your team does.

### Will it overwrite my files?

No. A file that was already there, or that you have edited, is left alone, and `init` tells you which ones. In an existing `AGENTS.md`, `CLAUDE.md` or settings file it adds its own part and leaves the rest as it was.

### Which programming languages does it support?

All of them: the skills and the guard do not depend on a language. It finds the usual commands, such as install, test and lint, in projects written in JavaScript, TypeScript, Python, Go, Rust, Java, Kotlin, C#, Ruby, PHP, Elixir, Dart, Swift and C++, and the targets of a Makefile, justfile or Taskfile. If it finds none, `AGENTS.md` says so, and you fill them in.

### Does it send my code anywhere?

No. Nothing in it uses the network. `npx` downloads it from GitHub, and from then on everything runs on your machine.

### Does it slow my agent down?

Hardly. One check by the guard took about 40 milliseconds on an Apple laptop.

### How is it different from an AGENTS.md template?

A template is text, and an agent can overlook text. Here a guard runs before each command, whether or not the agent remembers the rule, and the knowledge base shows when it is out of date.

### How do I update it, or take it out?

Run `init` again to update. Files that you have edited stay as they are. `remove` deletes what the harness added and keeps what is yours, the knowledge base included.

## Contributing

Here is [how to contribute](https://github.com/baabar69/ai-engineering-harness/blob/main/CONTRIBUTING.md), [how to report a security problem](https://github.com/baabar69/ai-engineering-harness/blob/main/SECURITY.md) and [what has changed](https://github.com/baabar69/ai-engineering-harness/blob/main/CHANGELOG.md).

## License

[MIT](https://github.com/baabar69/ai-engineering-harness/blob/main/LICENSE)
