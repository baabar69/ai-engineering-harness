---
name: refactor-safely
description: Restructure code without changing what it does, in small steps that keep every test green. Use for untangling, splitting, merging, renaming or moving code. Not for changing behavior, which is build-change, or for speed, which is speed-up.
---

# Refactor safely

A refactor changes the shape of the code and nothing else. If behavior changes too, nobody can tell which of the two broke things.

## 1. Know why

Write down what will be easier afterwards ("adding a payment provider takes one file instead of six"). That is also when to stop. "Cleaner" is not a reason, because it never ends.

## 2. Pin down what it does today

- Find the tests that cover the code you will move. Break the code on purpose for a moment: if no test fails, it is not covered.
- Where cover is missing, write tests that record what the code does now, odd behavior included. If you find a bug, report it and leave it in: fixing it is a separate change.
- Find everyone who depends on it: callers, other services, jobs, scripts, reports, anything that reads its logs or its errors.

## 3. Move in small steps

- One kind of change at a time: rename, then move, then split.
- Run the tests after every step, and commit when they pass. Going back should cost minutes.
- Do not mix moving and editing in one commit. A reviewer can check a pure move in seconds and a mixed one hardly at all.
- For something large, put the new structure beside the old, move callers over one by one, then delete the old.

## 4. Check that nothing changed

- The tests you started with pass without having been edited. A test that needed editing means behavior, or a public name, has changed: say so.
- Same results, same errors, same side effects in the same order.
- The old path is gone: no unused copies, no leftover switches.

## 5. Report

What is easier now, with an example. What moved where. What you noticed and left alone.
