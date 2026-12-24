---
name: speed-up
description: Make something faster, or cheaper to run, by measuring first and changing one thing at a time. Use for slow pages, queries, jobs, builds and tests, and for high memory use or cloud bills.
---

# Speed something up

Measure, change one thing, measure again. Most guesses about what is slow are wrong, including yours.

## 1. Put a number on it

- What is slow, for whom, and how slow: the usual case, and the slowest one in twenty.
- What would be good enough. Without a target there is no end.
- Measure where it hurts: real data sizes, a normal machine, a normal connection. Ten rows on your laptop prove nothing.

## 2. Find where the time goes

Use a profiler, a trace, the query plan or the network panel. Write down the largest parts of the total. Something that takes 3% of the time cannot make it twice as fast.

## 3. Try things in this order

1. **Do not do it at all.** Work nobody uses, the same thing twice, data nobody shows.
2. **Do it fewer times.** One query per item in a list is the usual suspect: fetch them together.
3. **Let the database help.** Read the query plan. Look for a missing index, or for reading everything and throwing most of it away.
4. **Do it at the same time.** Calls that wait for each other without needing to.
5. **Do less each time.** Fewer fields, smaller pages, smaller images.
6. **Do it later.** Move what the user does not have to wait for to a background job.
7. **Remember the answer.** A cache comes last, because now you also have to know when the answer is out of date. Decide that before you add it.

## 4. One change, one measurement

- Measure the same way each time, several times, and compare the middle values. One run is noise.
- Keep a change only if it clearly pays. Undo it otherwise, however clever it is.
- Run the tests: fast and wrong is still wrong.

## 5. Keep it fast

Add something that fails when it gets slow again: a limit on the number of queries in a test, a size limit in the build, an alert on the slowest requests.

## Report

| | Before | After |
|---|---|---|
| <what was measured, and how> | | |

Then what you changed, what you tried and undid, and what the next largest part is.
