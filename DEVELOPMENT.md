# Development

Local checks, preview, and maintainer tooling for this framework repository.

## Setup

```bash
npm ci
npx serve .     # http://localhost:3000 — ES modules need a local server
```

## Quality checks

```bash
npm run lint
npm test
npm run manifest:framework   # regenerate framework-manifest.json after catalogue changes
npm run verify:framework     # check tree vs framework.lock.json + manifest hashes
```

CI (`.github/workflows/ci.yml`) runs the same checks on Node 24 for pushes and pull requests. Dependabot (`.github/dependabot.yml`) opens monthly grouped PRs for dev-dependency minor/patch updates and GitHub Actions; major npm bumps arrive as separate PRs.

See [USAGE.md](USAGE.md) for forking, Pages deploy, and the component catalogue.

## Releasing the framework

Maintainer-only (the script is not synced to forks). With a clean tree and a filled-in `[Unreleased]` in `CHANGELOG.md`:

```bash
npm run release:framework -- --suggest              # bump hint from [Unreleased]
npm run release:framework -- 1.2.0 --dry-run        # preview (also: major | minor | patch)
npm run release:framework -- 1.2.0                  # apply; optional --date YYYY-MM-DD
```

It bumps `FRAMEWORK_VERSION` and `framework.lock.json`, moves `[Unreleased]` into a dated section with compare links, regenerates the manifest, and runs verify / lint / test. It never commits, tags, or pushes — it prints those commands.

Pushing the `vX.Y.Z` tag runs `.github/workflows/release.yml` (framework repo only): it checks the tag matches `FRAMEWORK_VERSION`, the lock, and a CHANGELOG section (`npm run release:framework -- --check vX.Y.Z`), runs lint / test / verify, then creates the GitHub Release with that CHANGELOG section (`--notes X.Y.Z`) followed by GitHub’s generated PR list. A release that already exists for the tag is left alone. Judgement calls (version choice, catalogue lifecycle) live in the [`release-framework`](.cursor/skills/release-framework/SKILL.md) skill.

## Upgrading the forks

Maintainer-only. Once the release tag is on GitHub, upgrade every fork and open a PR in each:

```bash
npm run upgrade:forks -- --dry-run              # everything except push / PR; keeps the clones
npm run upgrade:forks                           # latest tag, all forks
npm run upgrade:forks -- --only pqm-stepper     # comma-separated fork names
npm run upgrade:forks -- --version 1.2.0        # a specific released tag
npm run upgrade:forks -- --agent needed         # when you know the change is simple
npm run upgrade:forks -- --bump minor           # app version bump (default: patch)
npm run upgrade:forks -- --release              # after merging: tag and release the apps
```

It needs `gh` and `claude` signed in. Forks are found by looking for a `framework.lock.json` whose `source` is this framework in the signed-in account’s repositories. Each one is cloned fresh into the temp folder, so local checkouts are not touched, and its lint, test and verify scripts run before and after the sync.

Each page is also loaded in headless Chromium before and after (`npx playwright install chromium` once per machine). New errors, parts that appear or disappear, and large height changes are passed to the agent and listed in the PR. Only the state after load is compared, so click through the app yourself before merging.

| `--agent` | When Claude adapts the app code |
| --------- | ------------------------------- |
| `auto` (default) | Patch upgrades as `needed`; minor and major upgrades as `always` |
| `needed` | Only if the sync or a check newly fails, a page looks different, or the changelog range contains `**Breaking` |
| `always` | Every upgrade |
| `never` | Script only |

- The jump is measured per fork, from its own lock version.
- Forks already on the version, or with a `framework-migrate-vX.Y.Z` branch, are skipped, so the command can be repeated. To redo an upgrade, close its PR and delete the branch.
- A PR opens as a **draft** if a check fails, a page has new errors, or the agent did not finish. If the sync itself fails, no PR is opened; the log path is printed.
- Each PR raises the fork’s `APP_VERSION` by `--bump` (`patch`, `minor`, `major` or `none`). A version that has no tag yet counts as unreleased and is kept.
- Merging a PR deploys that app to Pages. Check the app in a browser first, especially where the fork has few tests.

### Releasing the upgraded apps

After merging the PRs, run `npm run upgrade:forks -- --release` (add `--dry-run` to preview, `--only` to limit it). For each fork it takes the latest merged upgrade PR, tags its merge commit with the `APP_VERSION` at that commit, and creates a GitHub release with generated notes. The title and pre-release setting follow the fork’s previous release.

A fork is skipped while checks on the merge commit are running or have failed, if the version is already tagged, or if the fork has never been tagged. Run it again once that is resolved; finished forks are skipped.

The agent’s instructions are in [`scripts/lib/upgrade-agent-prompt.md`](scripts/lib/upgrade-agent-prompt.md).

## README demo scroll capture

Regenerate a looping scroll of [`demo.html`](demo.html) for README media. This is **dev-only** tooling under `scripts/` — it does not ship in `app/` or change the demo page for users.

Behaviour:

- **Removes** site header, footer, and page-nav from the DOM (not just hidden)
- Turns off sticky section headers
- **Duplicates `#main`** so after the last section you overscroll into the first section again (infinite carousel)
- Captures **screenshots only while scrolling** — no frozen lead-in at the top or hold on the footer
- Encodes **animated AVIF** by default (optional WebP / WebM / GIF via `--format`); looping the file should look endless

### Prerequisites

```bash
npm ci
npx playwright install chromium   # once per machine
```

Encoding uses system `ffmpeg` if on `PATH`, otherwise the bundled [`ffmpeg-static`](https://www.npmjs.com/package/ffmpeg-static) binary from `npm ci` (needs `libaom-av1` + `avif` muxer for the default format).

### Record

```bash
npm run capture:demo
```

| File | Notes |
| ---- | ----- |
| `res/demo-scroll.avif` | Default — animated AVIF (AV1), infinite loop |
| `res/demo-scroll.webp` | With `--format webp` |
| `res/demo-scroll.webm` | With `--format webm` |
| `res/demo-scroll.gif` | With `--format gif` |

Defaults: **dark** theme, viewport **1400×1000**, **45s** / **30 fps** capture (auto-boosts frame count if scroll steps would be too large), format **avif**.

AVIF / WebP delivery defaults aim for **≤ ~10 MB**: AVIF starts at CRF 32 / 20 fps / 800px (`libaom-av1`), WebP at quality 70; both ease quality → fps → width until under `--max-mb` (default `10`; `0` disables). Capture stays dense so motion remains smooth after fps downsampling.

### Useful options

```bash
npm run capture:demo -- --help
npm run capture:demo -- --preview              # headed browser; inspect the carousel seam
npm run capture:demo -- --show-titles          # keep Theme / Properties headings (hidden by default)
npm run capture:demo -- --headed               # show Chromium while capturing frames
npm run capture:demo -- --theme light
npm run capture:demo -- --format webp          # animated WebP instead of AVIF
npm run capture:demo -- --format webm          # often smoothest in desktop players
npm run capture:demo -- --format gif
npm run capture:demo -- --format avif,webp     # several at once
npm run capture:demo -- --max-mb 10            # default size budget (avif/webp)
npm run capture:demo -- --width 1400 --out-width 900   # capture wide, export narrower
npm run capture:demo -- --reuse-frames                 # re-encode only (uses res/.demo-scroll-frames)
npm run capture:demo -- --reuse-frames --out-width 800 --avif-crf 28
npm run capture:demo -- --clean-frames                 # delete frames after encode
npm run capture:demo -- --avif-crf 28 --out-fps 24 --max-mb 0
npm run capture:demo -- --duration 16000 --fps 60 --width 900 --height 560
npm run capture:demo -- --basename demo-scroll-dark --theme dark
```

`--width` / `--height` are the **browser viewport** used while capturing. `--out-width` only scales the encoded AVIF/WebP (and size-budget passes may shrink it further). `--dpr` is unrelated: it multiplies screenshot resolution for sharper pixels (e.g. `2` = Retina), and usually makes files larger.

Frames are kept in `res/.demo-scroll-frames/` after capture (with `frames-meta.json`) so you can tweak encode settings via `--reuse-frames` without re-scrolling the demo. Pass `--clean-frames` to remove them when finished.

| Path | Role |
| ---- | ---- |
| [`scripts/capture-demo-scroll.mjs`](scripts/capture-demo-scroll.mjs) | CLI, frame capture, ffmpeg encode |
| [`scripts/lib/capture-demo-prepare.mjs`](scripts/lib/capture-demo-prepare.mjs) | Injected prep (strip chrome/titles, clone `#main`) |

### Release habit

When the demo changed in a meaningful way, regenerate media before cutting a framework release (`release-framework` checklist includes this as optional).
