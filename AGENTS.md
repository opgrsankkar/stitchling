# Instructions for coding agents

What the game is, how it is laid out and how to test it is in `README.md`.

## Changes go through pull requests

- Never push to `main`, and never merge a pull request unless you are asked to merge that one.
- Start a branch from an up-to-date `origin/main`, push the branch, and open a pull request into `main`.
- Commit or push only when asked. Being asked to "publish" or "push to GitHub" means opening a pull request.
- This repository is public. Author and commit with a GitHub no-reply address, and check with
  `git log --format='%ae %ce' origin/main..HEAD` before pushing. Never push a branch that does not start from
  `origin/main`: older local branches hold private history.
- In the pull request, say what changed for the player and what was tested.

## Before opening one

- `npm run build` and `npm run playtest` both pass. Set `CHROME_PATH` if Chrome is not installed.
- Anything new that looks solid has a collider: see "What is solid" in `README.md`.
