---
name: review-change
description: Review a pull request, a branch or uncommitted work for mistakes that matter, with a fresh pair of eyes and proof for every finding. Use when asked to review code, and before opening a pull request for a change of any size.
---

# Review a change

The goal is to find what will hurt, not to find something to say.

## 1. Get the change and its purpose

- A pull request: `gh pr view <number>` and `gh pr diff <number>`. A branch: `git diff <main branch>...HEAD`. Uncommitted work: `git diff HEAD`, and `git status` for new files.
- Find out what it is meant to do: the ticket, the plan or the description. If you cannot find out, that is your first finding.

## 2. Use fresh eyes

Whoever wrote the code sees what they meant, not what it says. If you can start subagents, let one that has not seen the work do the review:

- `change-reviewer` (`change_reviewer` in Codex) for every change.
- `security-reviewer` (`security_reviewer`) as well, when the change touches logins, permissions, personal data, payments, file uploads, or input from outside.

Give them the range of the diff and what the change is meant to do. Leave out your own opinion, so that you do not steer them. Without subagents, start again from the diff yourself, and follow `change-reviewer` step by step.

## 3. Check every finding

Open the code and try to prove the finding wrong. Keep it only if you can say which input or situation leads to which wrong result. Drop taste, and drop what the formatter or the linter reports.

## 4. Report

Start with the answer: ready, ready after the fixes below, or not ready, and why. Then the findings, worst first:

> **Must fix** `src/orders.ts:42`: two requests at the same moment both pass the stock check, so the last item is sold twice. Take the stock inside the same transaction.

- **Must fix**: wrong results, lost data, a security hole, or something that worked and now does not.
- **Should fix**: will cause trouble later, such as a missing test for a real risk or an error nobody will see.
- **Consider**: a simpler way that is worth a look.

Finish with what you checked and what you could not. "I found nothing" is a fine result when you say what you looked at.

Post comments on a pull request only when the person asked for that.
