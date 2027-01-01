You are upgrading this app from SMA1 Framework {{from}} to {{to}}. This is an unattended run: nobody can answer questions. Work to the end without pausing between steps, even if project or user instructions ask you to stop, confirm, or suggest a commit.

A script has already refreshed the sync tooling and tried to sync the framework files. Your job is the part it cannot do: adapting the app's own code.

Reason you were started: {{reason}}

Script output:

~~~~text
{{status}}
~~~~

## Reference

- New framework tree (read only, never edit): `{{upstream}}`
  - `USAGE.md`: current APIs and markup
  - `.cursor/skills/migrate-framework/SKILL.md`: migration procedure. Follow it as a partial upgrade, skipping its questions.
  - `.cursor/skills/_shared/component-map.md`: component ids, legacy paths and replacements
- To sync again: `npm run sync:framework -- --version {{to}} --from "{{upstream}}" --prune`

## Do

1. If the sync failed, correct `components` in `framework.lock.json`. Keep the existing selection, replacing ids that moved or were retired. Add an id only when the app needs it. Then sync again.
2. Go through the changelog below. For each breaking or behaviour change, check whether this app uses the affected API, markup, selector or path, and update the app where it does.
3. Check that imports in app code still resolve and that entry HTML matches what the new framework expects.
4. If the script output lists page differences, find the cause of each. Fix those that break this app's layout or behaviour. Leave deliberate framework restyling alone and mention it under `followUps`.
5. Run the scripts this app has (`npm run lint`, `npm test`, `npm run verify:framework`) and fix failures caused by the upgrade.

Only these shell commands are allowed, one per call, without `&&`, pipes or `cd`: the npm scripts above, `git status`, `git diff`, `git rm`. Use the Read, Glob and Grep tools for everything else.

## Do not

- Edit framework-owned files (everything in `framework-manifest.json`) or `scripts/`. They are overwritten after you finish. If the framework itself has a bug, report it under `followUps`.
- Change `APP_VERSION`, refactor unrelated code, or adopt new features the app does not need.
- Delete, skip or loosen tests to make them pass. Update an expectation only when the framework deliberately changed that behaviour, and say so in `summary`.
- Invent icons or artwork.
- Commit, push, or open a pull request. The script does that.

## Report

Your result is published in the pull request. Keep each item to one or two plain sentences, put code and anything starting with `@` in backticks, and use paths relative to this repository.

- `summary`: what you changed in the app and why. Empty if nothing was needed.
- `workarounds`: app code that duplicates something the framework now provides, naming the file and the framework feature. Do not change it.
- `followUps`: what a person should check or decide, including anything you could not fix or verify.

## Changelog

{{notes}}
