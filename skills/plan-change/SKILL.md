---
name: plan-change
description: Turn a request, a ticket or a rough idea into a short plan with checks that prove when it is done. Use before building anything that touches several files, changes behavior people rely on, or can be read in more than one way. Skip it for typos and one-line fixes.
---

# Plan a change

A plan is ready when someone else could build it without asking you anything, and could tell afterwards whether it worked.

## 1. Find out what is being asked

- Write the result in one sentence: who can do what, that they cannot do today.
- Read before you ask. Open the code the change will touch, the tests that cover it and the last few commits there.
- List what you still do not know. Ask only what the code, the docs and the history cannot answer. Ask it all at once, and say which answer you would pick.

## 2. Look for what can go wrong

Go through this list and keep only what applies:

- **Data**: rows, files or messages that already exist in the old shape. If there are any, read the `migrate-safely` skill too.
- **Callers**: other code, services or people that use what you are changing.
- **Access**: who must not be able to do this.
- **Failure**: the call that times out, the job that runs twice, the user who clicks twice.
- **Size**: ten items today, a hundred thousand next year.
- **The way back**: how to undo it after it is released.

## 3. Write the checks before the design

A check is something a person or a test can do and see. Write one for the normal case, one for a refusal, and one for each risk you kept.

- Good: "Sending the same order twice with the same key returns the first order and creates no second one."
- Not a check: "Handles duplicates properly."

## 4. Pick the smallest design that passes the checks

- Use what the codebase already has. A new dependency, service or pattern needs a reason.
- When two designs are close, pick one and say in a sentence why the other lost.
- Cut the work into slices that each leave the product working. If a slice would take more than half an hour to review, cut it again.

## 5. Write it down

```markdown
# <the result, in one sentence>

**Now:** how it works today, with file paths
**After:** what is different for the person using it

## Checks
1. <do this> gives <this result>

## Slices
1. <what works after this slice> (files it touches)

## Risks
- <risk>: <what the plan does about it>

## Left out
- <what someone might expect here, and why it is not included>

## Questions
- <question> (I would pick: <answer>)
```

Keep a small plan in the conversation. Save a large one where the team keeps such notes, so the next person finds it.

## 6. Go, or wait

Start building right away when the plan is small, can be undone and has no open questions. Wait for a yes when it deletes or converts data, changes who can see what, changes something other teams or customers use, costs money, or was asked for as a plan only.
