# A knowledge base for AI coding agents that knows when it is out of date

AI coding agents do better work when they can look up how a project works. Written docs give them that, until the code moves on and nobody notices. Here every page names the files it describes, so a check can list the pages whose files have changed since someone last compared the two.

- [Set it up](#set-it-up)
- [Let an agent fill it in](#let-an-agent-fill-it-in)
- [Keep it true](#keep-it-true)
- [How it knows that a page is out of date](#how-it-knows-that-a-page-is-out-of-date)
- [What it cannot do](#what-it-cannot-do)
- [Keep it in another folder](#keep-it-in-another-folder)

## Set it up

Run this in your repository. You do not need `init` first.

```bash
npx github:baabar69/ai-engineering-harness kb
```

It reads your files and writes a page for each thing it finds, in `docs/kb`:

| Page | When you get it | What is already filled in |
|---|---|---|
| Overview | Always | The description from your package file |
| Architecture | Always | The parts, what each is built with, and the services in your compose file |
| Codebase map | Always | The folders, with how many files each has and of which type |
| Conventions | Always | The linters and formatters that already check things |
| Glossary | Always | Nothing yet: only you know which words mean something special |
| Decisions | Always | The first one, about keeping this knowledge base |
| Data | There is a database, a schema or a folder of migrations | Where the data lives, and the models in a Prisma schema |
| Configuration | The code reads environment variables | Their names and where they are used, never a value |
| Operations | There are workflows or deploy files | What runs by itself, and when |

What the files cannot say becomes a question, marked `TODO(kb)`. In a clone of Express that made 9 pages with 18 open questions.

## Let an agent fill it in

Tell your agent:

> Use the knowledge-base skill to fill in docs/kb.

It answers questions from the code, the tests and the git history, and names the file that shows each answer. It collects what it cannot find and asks you all of it at once. The skill tells it to leave a question open rather than guess.

From then on `AGENTS.md` sends agents to the knowledge base before they change a part they do not know, and asks them to fix a page in the same change that makes it untrue.

## Keep it true

```bash
node .harness/kb.mjs check
```

This is what it says in that clone of Express, with every question answered, after a workflow was edited and a file was renamed:

```text
  broken     overview.md: mentions lib/utils.js, which does not exist
  stale      operations.md: .github/workflows/ has changed since this page was checked

9 pages: 1 broken, 1 stale
```

| It says | It means | Exit code |
|---|---|---|
| `broken` | A link, a heading or a file that the page names does not exist | 1 |
| `lost` | No other page leads to this one, so nobody will find it | 1 |
| `stale` | The files behind the page have changed since someone compared them | 0, or 1 with `--strict` |
| `unfinished` | The page still has open questions | 0, or 1 with `--strict` |

Read a stale page next to its files, fix what is wrong, then record that you did:

```bash
node .harness/kb.mjs mark operations.md
```

### In your pipeline

```yaml
- uses: actions/checkout@v7
- uses: actions/setup-node@v7
  with:
    node-version: 24
- run: node .harness/kb.mjs check
```

There is nothing to install, and a shallow clone is enough. Start without `--strict`: a stale page is a reason to look, not a reason to block a release.

## How it knows that a page is out of date

A page names its sources at the top:

```yaml
---
sources:
  .github/workflows/: 78bd650e8560
---
```

The number is a short hash of the contents of that file, or of everything in that folder. `mark` writes it, and `check` works it out again and compares. It comes from what is in the files and not from commits, so a rebase, a squash merge or a fresh clone does not change it. Files that git ignores do not count, and neither does the knowledge base itself.

Name the few files that would make the page wrong if they changed. A page about your API that names all of `src/` is stale every day, and soon nobody looks.

## What it cannot do

- **It cannot read.** It knows that files have changed, not whether the page is now wrong. A person or an agent has to compare them.
- **It believes `mark`.** Someone who marks a page without reading it gets a clean report and a wrong page.
- **It misses pages without sources.** The overview and the glossary name none, so they are never reported as stale.
- **It cannot know why.** The first pages repeat facts from your files. The reasons behind them are the useful part, and those come from you.

## Keep it in another folder

```bash
npx github:baabar69/ai-engineering-harness kb --path wiki
```

The pages are yours from the moment they exist. Updating the harness never changes them, and removing it leaves them where they are.

## Related

- [All commands, and what else the harness adds](../README.md)
- [Which agents read which files](agents.md)
- [What the guard stops](guardrails.md)
- [The skill that agents follow when they write a page](../skills/knowledge-base/SKILL.md)
