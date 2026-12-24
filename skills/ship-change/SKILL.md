---
name: ship-change
description: Take finished work through the last checks to a clean commit and a pull request that is easy to review. Use when asked to commit, push, open a pull request or get a change ready for release.
---

# Ship a change

## 1. Check it now, not from memory

- Run the tests, the linter, the type checker and the build on exactly what you will commit. A run from before your last edit does not count.
- Read the whole diff. Take out debug output, commented-out code, files that do not belong, and anything that looks like a key or a password.
- Fix the docs and the knowledge base pages that this change makes untrue.

For anything larger than a small fix, use `review-change` before you go on.

## 2. Commit

- On a branch, never straight to the main one.
- One commit does one thing, and the project still works after it.
- The first line says what changes for the reader of the history. The text below says why, because the diff already shows what. Follow the style of the commits that are there.

## 3. Open the pull request

Push and open it when the person asked for that. If they asked for a commit, stop after the commit.

```markdown
<What someone can do now, or what no longer goes wrong. One or two sentences.>

## Why
<The problem, and a link to the ticket if there is one.>

## How to check it
1. <Steps, and what you should see.>

## Risk
<What could go wrong, how you would notice, and how to undo it. "Low: only changes text" is fine.>
```

Add a screenshot or a short recording when something visible changes. Say so if a part is unfinished or untested.

## 4. Look after it

- Watch the checks that run on the pull request. When one fails, find out why (`fix-bug`) instead of running it again and hoping.
- Answer every review comment with a change, or with a reason.

## 5. Leave these to a person

Get a clear yes, for this change and at this moment, before you merge, deploy, publish a package, force-push, or skip a check. A yes from yesterday, or for another change, does not count.
