## Framework repo: no fork fixes

This repository is the framework. Work done here changes the framework only.

1. Never edit, patch, or open PRs against fork repositories (sibling app repos with a `framework.lock.json`), even when a reported issue comes from a fork.
2. Never add fork-specific workarounds to the framework. A framework change must fix a genuine framework defect or add general capability.
3. When triaging a fork issue, determine where the root cause lives:
   - **Framework** — fix it here; the fork picks it up via `migrate-framework`.
   - **Fork** — do not fix it; tell the user what the fork-side cause is (file, rule, and suggested change) so they can fix it in the fork.
   - **Both** — fix only the framework part here and report the fork part.
4. Reading fork code to diagnose is fine; changing it is not.
