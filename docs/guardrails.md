# Guardrails for Claude Code and Codex

AI coding agents run commands on your machine with your rights. The guard is a small script that runs before each of those calls. It refuses a few, asks you about others, and says nothing about everyday work.

`init` adds it to a repository as one readable file, `.harness/guard.mjs`, and connects it to both agents.

- [What it stops](#what-it-stops)
- [What it lets through](#what-it-lets-through)
- [Claude Code and Codex answer differently](#claude-code-and-codex-answer-differently)
- [Change what it does](#change-what-it-does)
- [Check the commits that people make](#check-the-commits-that-people-make)
- [What it cannot see](#what-it-cannot-see)
- [When it gets something wrong](#when-it-gets-something-wrong)

## What it stops

"Deny" means the call does not run. "Ask" means you see the command and the reason, and decide.

| Rule | Answer | What it stops |
|---|---|---|
| `secret-read` | deny | Reading a file that holds secrets: `.env`, private keys, cloud and registry logins |
| `secret-commit` | deny | Committing a secrets file, or a line that looks like an API key, a token or a private key |
| `disk-wipe` | deny | Deleting the root folder, a home folder or a system folder, or writing straight to a disk |
| `secret-write` | ask | Writing, moving or adding to git a file that holds secrets |
| `secret-print` | ask | Printing every environment variable, or one whose name looks like a secret |
| `folder-delete` | ask | Deleting the whole project, a folder above it, `.git`, or a path that starts with a variable that may be empty |
| `lost-work` | ask | Git commands that throw away uncommitted work, when there is work to lose |
| `history-rewrite` | ask | Force-pushing, deleting a remote branch, or rewriting history |
| `skipped-checks` | ask | Skipping the checks of a repository with `--no-verify` |
| `data-loss` | ask | `DROP`, `TRUNCATE`, `DELETE` without `WHERE`, and the reset commands of common database tools |
| `infrastructure` | ask | Destroying cloud resources, clusters, volumes or stacks |
| `going-public` | ask | Publishing a package, releasing, deploying to production, merging a pull request, or changing a repository itself |
| `unseen-code` | ask | Running a script straight from the internet |
| `open-permissions` | ask | Making a whole folder writable by everyone |
| `guard-change` | ask | Changing this guard or the settings that run it |

## What it lets through

People switch off a guard that interrupts all day, so it looks at the situation and not only at the command:

| The agent runs | The guard |
|---|---|
| `npm test`, `git push`, `rm -rf node_modules` | Says nothing |
| `cat .env` | Denies it |
| `cat .env.example` | Says nothing: example files hold no secrets |
| `git reset --hard` with uncommitted work | Asks |
| `git reset --hard` with nothing to lose | Says nothing |
| `git push --force` | Asks |
| `git push --force-with-lease` | Says nothing: git itself refuses when someone else has pushed |
| `psql -c "DELETE FROM users"` | Asks |
| `psql -c "DELETE FROM users WHERE id = 7"` | Says nothing |

## Claude Code and Codex answer differently

**Claude Code** can show you a question, so "ask" means that you decide.

**Codex** hooks cannot ask. Codex would run the command anyway, so there the guard denies it, says why, and leaves it to you to run it yourself. Codex also runs the hooks of a project only after you have trusted them: open Codex in the repository once and run `/hooks`.

`npx github:baabar69/ai-engineering-harness doctor` tests the guard for both.

## Change what it does

Create `.harness/guard.json`:

```json
{
  "allow": ["test/fixtures/*.pem"],
  "off": ["skipped-checks"]
}
```

- `allow` lists files that look like secrets and are not.
- `off` lists the rules you do not want, by the names in the table above.

To commit a line that looks like a key and is not one, put `harness:allow-secret` in a comment on that line.

## Check the commits that people make

The guard sees what an agent does. To check everyone's commits as well, run it from a git pre-commit hook:

```bash
node .harness/guard.mjs --staged
```

When a file you are about to commit holds something that looks like a key, it stops the commit. It says what kind of key it found and in which file, and never shows the key.

## What it cannot see

The guard is a seat belt and not a sandbox. It reads commands, and these get past it:

- **Scripts.** `bash cleanup.sh` can do anything, and the guard sees only its name.
- **Hidden commands**, for example text that is decoded and then run.
- **Other machines.** It does not look inside `ssh server "..."`.
- **Broad searches.** `grep -r KEY .` can print a line from a secrets file.
- **PowerShell commands.**
- **Other tools.** It watches the shell and the file tools of Claude Code and Codex. It does not watch MCP servers or other agents.
- **Its own failure.** If Node is missing or the script breaks, the agent carries on without it.

For real isolation, use your agent's sandbox or a container, and give agents keys that cannot do much harm: a read-only database user, or a token for one repository.

## When it gets something wrong

It stopped something harmless, or let something harmful through? [Tell us the command](https://github.com/baabar69/ai-engineering-harness/issues/new?template=guard.yml), with real names and keys replaced. Each report becomes a test.

## Related

- [All commands, and what else the harness adds](../README.md)
- [Which agents read which files](agents.md)
- [A knowledge base that knows when it is out of date](knowledge-base.md)
- [Report a security problem privately](https://github.com/baabar69/ai-engineering-harness/blob/main/SECURITY.md)
