## Framework repo: no fork fixes

Maintainer-only rule for the framework repository itself (not synced to forks). If this checkout is an app fork (`APP_VERSION` in `app/version.js` is not `0.0.0`, or the repo is not the SMA1 Framework), ignore this file and follow [`framework-ownership.md`](framework-ownership.md) instead; `init-app` deletes it.

This repository is the framework. Work done here changes the framework only.

1. Never edit, patch, or open PRs against fork repositories (sibling app repos with a `framework.lock.json`), even when a reported issue comes from a fork. Two exceptions, only when the user asks for them:
   - Framework upgrade PRs opened by `npm run upgrade:forks`, and the app tags and releases its `--release` option creates after they are merged.
   - PRs that add or update a fork's CI workflow so those upgrades are checked.
2. Never add fork-specific workarounds to the framework. A framework change must fix a genuine framework defect or add general capability.
3. When triaging a fork issue, determine where the root cause lives:
   - **Framework** — fix it here; the fork picks it up via `migrate-framework`.
   - **Fork** — do not fix it; tell the user what the fork-side cause is (file, rule, and suggested change) so they can fix it in the fork.
   - **Both** — fix only the framework part here and report the fork part.
4. Reading fork code to diagnose is fine; changing it is not.
