---
name: build-change
description: Write the code for a planned change in small steps, each proven by a test that failed first. Use when adding or changing behavior in a codebase. For something that is broken use fix-bug, and for restructuring without new behavior use refactor-safely.
---

# Build a change

## 1. Start from a known state

- Work on a branch, not on the main one.
- Run the tests before you change anything. If some already fail, write down which, so that nobody blames your change for them.
- Find the closest thing the codebase already does, and read it from start to finish. Your code should look like its neighbor.

No plan yet, and more than one file to change? Use `plan-change` first.

## 2. One check at a time

For each check in the plan:

1. Write a test that describes it, at the level where a user or a caller would notice.
2. Run it and watch it fail. If it passes already, or fails because of a typo or a missing import, it proves nothing yet.
3. Write the least code that makes it pass.
4. Run it again, together with the tests around it.
5. Tidy up while everything is green: names, duplication, dead code you just made.

A test cannot always come first, for example for layout, settings or an experiment. Then decide how you will check it before you write it, and do that check.

## 3. Rules while building

- Never weaken, skip or delete a test to get to green. If a test is wrong, say why, and change it as a step of its own.
- Fake only what is outside your control: the network, the clock, other companies' services. Use the real thing for your own code.
- Handle the failure where something useful can be done about it. An error that is caught and ignored becomes tomorrow's mystery.
- Leave unrelated code alone. Write down what you noticed and report it at the end.
- Stop and say so when the plan turns out to be wrong. Do not quietly build something else.

## 4. Before you say it is done

- Run the whole test suite, the linter and the type checker. `AGENTS.md` lists the commands.
- Use the thing yourself: start it, and go through every check by hand, including the one that must be refused.
- Read your own diff line by line, as if someone else had written it. Remove debug output and leftovers.
- If a page in the project's docs or knowledge base is no longer true, fix it in the same change.

## 5. Report

Say what works now, then list each check with the command or the steps that proved it and what you saw. Say what you did not check, what you left out, and what you noticed on the way.
