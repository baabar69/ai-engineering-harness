---
name: knowledge-base
description: Fill in, use and maintain the knowledge base of a project (docs/kb), so that people and AI agents can look up how it works. Use to set one up, to answer its open questions, when a page is out of date, or to record a decision.
---

# Look after the knowledge base

A page is worth having only if it is true. When you are not sure, write the question down, not a guess.

`.harness/manifest.json` says where the knowledge base is (`kb`), usually `docs/kb`. If there is none yet, offer to set it up with `npx github:baabar69/ai-engineering-harness kb`. That command writes the first pages from what the repository already shows, and marks what it could not find with `TODO(kb)`.

## Fill it in

1. Read `README.md` in the knowledge base, then go page by page. When the project is large and you can start subagents, give each one a page.
2. Answer each `TODO(kb)` from the code, the tests, the settings and the git history. Name the file that shows it, in backticks: `src/api/orders.ts`. Then remove the marker.
3. Leave a question in place if the files do not answer it. Collect those, ask the person all of them at once, and write their answers down with who said it and when.
4. List the files a page describes under `sources`, at its top. Choose the few files or folders that would make the page wrong if they changed:

   ```yaml
   ---
   sources:
     src/api/:
     docker-compose.yml:
   ---
   ```

5. Record that the page matches them, then look at the whole:

   ```bash
   node .harness/kb.mjs mark architecture.md
   node .harness/kb.mjs check
   ```

## What makes a page good

- It says how things are **today**. Plans and wishes go in tickets.
- The answer comes first and the background after it.
- It holds what the code cannot say: why it is like this, how the parts fit together, what surprises people. A list of functions is out of date tomorrow, and the code has it anyway.
- It covers one subject and stays under about 150 lines. Link to another page instead of repeating it.
- It can be reached from `README.md` in the knowledge base, with a line that says when to read it.
- It has no passwords, keys, customer names or personal data.

## When a page is out of date

`check` lists pages whose files have changed since someone last compared them:

1. See what happened: `git log -p --since=<when the page last changed> -- <source>`.
2. Compare each statement on the page with the code as it is now. Fix what is wrong, and delete what no longer matters.
3. Run `mark` for that page. Never run `mark` just to silence the message: it says that you compared them.

## Record a decision

When a choice would make a new engineer ask "why?", add `decisions/<next number>-<short-name>.md`:

```markdown
# <number>. <what was decided>

Date: <today>

## Why this came up
## What was decided
## What else was considered, and why not
## What follows from it
```

Do not rewrite an old decision. Add a new one that says which one it replaces.
