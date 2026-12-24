# Contributing

Bug reports, guard mistakes and small fixes are all welcome. For a new skill or a new command, please open an issue first, so that you do not build something that does not fit.

## Get started

You need Node 22 or newer and git. There is nothing to install.

```bash
git clone https://github.com/baabar69/ai-engineering-harness
cd ai-engineering-harness
npm test
```

To try your change on a real project without writing anything:

```bash
node bin/cli.mjs init --dir ../some-project --dry-run
```

## What makes a change easy to accept

- **A guard rule** comes with tests for what it stops, and for the everyday commands it must let through.
- **A skill** says what to do, in what order, and how to tell that it is done. It works for any language and any company, and stays under about 600 words.
- **Everything else** comes with a test that fails without your change.
- No new dependencies and no network calls.
- Docs change in the same pull request as the code they describe.

[AGENTS.md](AGENTS.md) shows where things are. By contributing, you agree that your work is published under the [MIT license](LICENSE).
