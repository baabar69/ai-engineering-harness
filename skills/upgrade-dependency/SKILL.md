---
name: upgrade-dependency
description: Add a library, or move a library, framework or runtime to a new version, without surprises. Use for version bumps, security updates, end-of-life versions, and before installing any package the project does not have yet.
---

# Add or upgrade a dependency

## Before you add one

- Look for what the project or the language already offers. A few lines of your own are often cheaper than a package you have to keep up to date.
- Look the package up in its registry before installing it. AI agents invent package names, and people publish harmful packages under invented and misspelled names. Check the exact name, the publisher, the source repository, the last release and how many people use it.
- Check the license.

## Upgrade in this order

1. **Say why.** A security fix, a feature you need, or a version that is no longer supported. That also decides how far to go: the smallest version that solves it is often enough.
2. **Read what changed.** Open the project's own release notes or migration guide for every version between yours and the target. List the changes that touch something you use, and search the code for each one.
3. **Get a baseline.** Tests green, app starts, and the numbers you care about written down (build time, bundle size, response time).
4. **Upgrade one thing.** One package, or one family that has to move together. When you are several major versions behind, go one major version at a time.
5. **Use the package manager** and commit the lockfile. Read the lockfile's diff: a package you did not expect, or a new install script, deserves a look.
6. **Follow the new way of doing things.** Do not silence type errors, pin old sub-packages or copy the old behavior just to finish.
7. **Check what tests miss.** Start the app and use the features that depend on this package. Look for new warnings.
8. **Compare with the baseline.**

## If it does not work

Go back to the last version that did, write down what blocked you, and say what would unblock it. Half an upgrade with switched-off checks is worse than none.

## Report

From which version to which, why, the changes that affected this codebase and what you did about each, what you checked by hand, and anything that will need attention at the next major version.
