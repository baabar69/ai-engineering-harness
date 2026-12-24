# Which AI coding agents read AGENTS.md, skills and hooks

Most AI coding agents now read the same two things: instructions in `AGENTS.md`, and skills in `.agents/skills`. Hooks, which the guard needs, still differ from agent to agent. This page says what each agent uses of the files that the harness adds.

| Agent | Instructions | Skills | Reviewers | Guard |
|---|---|---|---|---|
| [Claude Code](#claude-code) | `CLAUDE.md`, which loads `AGENTS.md` | `.claude/skills` | `.claude/agents` | Yes |
| [Codex](#codex) | `AGENTS.md` | `.agents/skills` | `.codex/agents` | Yes, once you trust it |
| [GitHub Copilot](#github-copilot) | `AGENTS.md` | `.agents/skills` | No | No |
| [Cursor](#cursor) | `AGENTS.md` | `.agents/skills` | No | No |
| [Google Antigravity](#google-antigravity) | `AGENTS.md` | `.agents/skills` | No | No |
| [Gemini CLI](#gemini-cli) | `AGENTS.md`, after one setting | `.agents/skills` | No | No |
| [Others](#other-agents) | If they read `AGENTS.md` | If they read `.agents/skills` | No | No |

This was compared with the documentation of each agent on 24 December 2026. See also [what has been tried](#what-has-been-tried).

## Claude Code

- `CLAUDE.md` holds the line `@AGENTS.md`, so there is one text to look after.
- Name a skill with `/fix-bug`. From the plugin it is `/engineering-harness:fix-bug`.
- When the guard answers "ask", you see the command and decide.

Documentation: [instructions](https://code.claude.com/docs/en/memory), [skills](https://code.claude.com/docs/en/skills), [subagents](https://code.claude.com/docs/en/sub-agents), [hooks](https://code.claude.com/docs/en/hooks).

## Codex

- Name a skill with `$fix-bug`.
- Codex runs the hooks of a project only after you have trusted them. Open Codex in the repository once and run `/hooks`.
- Its hooks cannot ask a question, so the guard denies those calls and leaves them to you.
- The reviewers are told to read and not to write. Codex gives a subagent the rights of the session that started it, so this is an instruction and not a lock.

Documentation: [AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md), [skills](https://learn.chatgpt.com/docs/build-skills), [subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents), [hooks](https://learn.chatgpt.com/docs/hooks).

## GitHub Copilot

Copilot uses the nearest `AGENTS.md` above the file it is working on. It looks for skills in `.github/skills`, `.claude/skills` and `.agents/skills`.

Documentation: [instructions](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/add-custom-instructions/add-repository-instructions), [skills](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/create-skills).

## Cursor

Cursor reads `AGENTS.md`, and skills from `.agents/skills` and `.cursor/skills`. Its documentation pages now lead to docs.grok.com, and what is said here applies to the Agents Window described there.

Documentation: [rules](https://cursor.com/docs/context/rules), [skills](https://cursor.com/docs/context/skills).

## Google Antigravity

Antigravity reads `AGENTS.md` in the workspace folder and the folders above it, and skills from `.agents/skills`.

Documentation: [rules](https://antigravity.google/docs/rules/), [skills](https://antigravity.google/docs/skills/).

## Gemini CLI

Gemini CLI reads `GEMINI.md` unless you tell it otherwise. Put this in `.gemini/settings.json`:

```json
{ "context": { "fileName": ["AGENTS.md", "GEMINI.md"] } }
```

It finds the skills in `.agents/skills` without a setting.

Documentation: [context files](https://geminicli.com/docs/cli/gemini-md/), [skills](https://geminicli.com/docs/cli/skills/).

## Other agents

[agents.md](https://agents.md/) keeps a list of the agents that read `AGENTS.md`, and [agentskills.io](https://agentskills.io) explains the format of the skills. An agent that reads the first gets the instructions, and one that reads the second gets the skills too.

## What has been tried

- **Claude Code 2.1:** in a real session it found the skills and the reviewers, and the guard stopped `cat .env`.
- **Codex:** the guard is tested with calls in the form that the Codex documentation describes. Nobody has tried it in a live Codex session yet.
- **The other agents:** this page follows their documentation. Nobody has tried them yet.

Did you try one? [Tell us how it went](https://github.com/baabar69/ai-engineering-harness/issues/new/choose).

## Related

- [All commands, and what else the harness adds](../README.md)
- [What the guard stops](guardrails.md)
- [A knowledge base that knows when it is out of date](knowledge-base.md)
