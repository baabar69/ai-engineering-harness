# Security

Please report a security problem privately: open the **Security** tab of this repository and choose **Report a vulnerability**. Say what happens, how to make it happen, and which version you used.

## What counts

- The harness writes outside the repository it was asked to work on.
- It prints, stores or passes on the value of a secret.
- Something inside a repository makes the harness run a command of its own choosing.

## What is a normal issue

The guard misses a dangerous command. The guard is a seat belt and not a sandbox, and [what it cannot see](docs/guardrails.md#what-it-cannot-see) is written down. Open an issue, so that everyone gets the fix.

## Versions

Fixes go into the newest version. Run `init` again to get it.
