---
name: migrate-safely
description: Change something that is already in use, such as a database table, an API, an event, a queue message or a file format, without downtime or lost data. Use whenever old data or old callers will meet new code.
---

# Migrate safely

During every release, old and new code run at the same time. Each step has to work with both, and each step needs a way back.

## 1. Know what is out there

- How much data, how fast it grows, and what odd shapes it really contains. Count them; do not trust the schema.
- Everyone who writes it and everyone who reads it: services, jobs, reports, exports, other teams, customers.
- How long old callers can live: a phone app may stay in use for years.

## 2. Split it into steps

| Step | What happens | The way back |
|---|---|---|
| 1. Add | The new column, table, field or version appears. Nothing uses it yet | Remove it |
| 2. Write both | New code writes the old and the new shape | Stop writing the new one |
| 3. Fill in | A job converts what already exists | Run it again |
| 4. Read new | Reads move over, behind a switch, compared with the old result first | Turn the switch |
| 5. Stop old | Nothing writes the old shape any more | Turn the switch |
| 6. Remove | The old shape goes | Only a backup |

Release each step by itself. Renaming a column is all six steps, not one.

## 3. The job that fills in

- Works in small batches with a pause between them.
- Can stop halfway and continue, and can run twice without harm.
- Shows how far it is and what it could not convert.
- Has been run on a copy of real data, with the time it took written down.

## 4. Locks

A change that takes no time on your machine can block every request on a large table. In PostgreSQL:

- `CREATE INDEX` blocks writes while it runs. Use `CREATE INDEX CONCURRENTLY`.
- Adding a foreign key or a check reads the whole table under a lock. Add it as `NOT VALID`, then run `VALIDATE CONSTRAINT`.
- Changing the type of a column usually rewrites the whole table. Add a new column instead.
- Set `lock_timeout`, so that a change that cannot get its lock gives up instead of making everyone queue behind it.

Other databases have their own list. Look it up for your version before you run anything.

## 5. APIs, events and files

- Adding is safe when readers ignore what they do not know. Check that they do.
- Removing, renaming, changing a type, or making an optional field required needs a new version or a new field.
- Give the old version an end date, tell the people who use it, and watch the numbers go down before you switch it off.

## 6. Before you remove anything

- Logs or counters show no use for a full business cycle, month end included.
- There is a backup, and someone has restored from it.
- A person has said yes to this step, knowing that it is the one that cannot be undone.
