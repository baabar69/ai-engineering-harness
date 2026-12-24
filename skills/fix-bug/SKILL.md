---
name: fix-bug
description: Find the real cause of a bug, a failing test, an outage or strange behavior, prove it, and fix it there. Use when something that should work does not, including tests that fail only sometimes.
---

# Fix a bug

No fix before a cause. A change that makes the symptom go away without explaining it hides the bug and adds a second one.

## If people are affected right now

Stop the harm first and look for the cause after. Roll back the last release, switch the feature off or add capacity. Keep the logs and the time it started: you need both later. Ask for a yes before you touch production.

## 1. See it happen

- Make it fail on purpose, with the fewest steps you can.
- Write down exactly what you did, what you expected and what you got, with the full error text.
- If you cannot make it fail, do not guess. Collect more: logs, versions, input, time, user. Add logging where you are blind, and wait for the next time.

## 2. Close in on it

- Ask what changed: code, data, settings, dependencies, traffic. `git bisect` finds the commit when an old version works.
- Start at the wrong result and walk backwards to the first place where a value is wrong. That place matters more than the place that crashed.
- Halve the search each time: check in the middle, then continue in the half that is wrong.
- Change one thing at a time, and undo what did not help.

## 3. Say the cause in one sentence

It must explain every symptom, and also why it works in the cases where it does work. If one fact does not fit, you have not found it yet.

Then test the explanation before you trust it: predict something you have not looked at ("if this is right, only accounts made before March fail") and look.

## 4. Fix it where it starts

1. Write a test that fails because of this cause.
2. Fix the cause, not the place where it surfaced.
3. Watch the test pass, then run the whole suite.
4. Go through the steps from part 1 again.

## 5. Look for its relatives

Search the code for the same mistake elsewhere. Fix what is close, and list the rest.

## Signs that you are guessing

- Adding a retry, a delay or a try/catch and hoping.
- Changing several things at once.
- "It works on my machine": then the difference between the machines is the lead.
- Running a flaky test again until it passes. Something makes it flaky: shared state, order, time or a race.

## Report

The cause, the fix, the test that proves it, the relatives you found, and what would have caught it earlier.
