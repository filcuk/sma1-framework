/**
 * Cut an SMA1 Framework release (maintainers only — not synced to forks).
 *
 * Usage:
 *   npm run release:framework -- <X.Y.Z | major | minor | patch> [--date YYYY-MM-DD] [--dry-run]
 *   npm run release:framework -- --suggest
 *   npm run release:framework -- --check X.Y.Z   # CI: tree is consistent for tag vX.Y.Z
 *   npm run release:framework -- --notes X.Y.Z   # print the CHANGELOG section body
 *
 * Bumps FRAMEWORK_VERSION and framework.lock.json, moves `[Unreleased]` into a
 * dated CHANGELOG section with compare links, regenerates the manifest, then
 * runs verify / lint / test. Never commits, tags, or pushes — it prints those
 * commands instead. See `.cursor/skills/release-framework/SKILL.md`.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  bumpVersion,
  compareSemver,
  extractReleaseNotes,
  parseSemver,
  readFrameworkVersion,
  releaseChangelog,
  releaseConsistencyProblems,
  setFrameworkVersion,
  setLockVersion,
  suggestBump,
  unreleasedBody,
} from "./lib/release.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = {
  changelog: path.join(ROOT, "CHANGELOG.md"),
  version: path.join(ROOT, "app", "version.js"),
  lock: path.join(ROOT, "framework.lock.json"),
};

function fail(message) {
  console.error(`release:framework: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = {
    target: null,
    date: null,
    dryRun: false,
    suggest: false,
    check: null,
    notes: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--suggest") args.suggest = true;
    else if (arg === "--check") args.check = argv[++i] ?? "";
    else if (arg === "--notes") args.notes = argv[++i] ?? "";
    else if (arg === "--date") args.date = argv[++i] ?? null;
    else if (arg.startsWith("--date=")) args.date = arg.slice("--date=".length);
    else if (!arg.startsWith("-") && !args.target) args.target = arg;
    else fail(`unknown argument: ${arg}`);
  }
  return args;
}

/** Local calendar date as YYYY-MM-DD. */
function today() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function git(...gitArgs) {
  const result = spawnSync("git", gitArgs, { cwd: ROOT, encoding: "utf8" });
  if (result.status !== 0) fail(`git ${gitArgs.join(" ")} failed: ${result.stderr.trim()}`);
  return result.stdout.trimEnd();
}

function runNpm(script) {
  console.log(`\n> npm run ${script}`);
  const result = spawnSync(`npm run -s ${script}`, {
    cwd: ROOT,
    stdio: "inherit",
    shell: true,
  });
  if (result.status !== 0) fail(`npm run ${script} failed (exit ${result.status})`);
}

const args = parseArgs(process.argv.slice(2));
const changelog = fs.readFileSync(FILES.changelog, "utf8");
const versionSource = fs.readFileSync(FILES.version, "utf8");
const lockSource = fs.readFileSync(FILES.lock, "utf8");

/** Accept `v1.2.3` (a tag name) as well as `1.2.3`. */
const stripV = (value) => String(value).replace(/^v/, "");

if (args.check !== null) {
  const version = stripV(args.check);
  const problems = releaseConsistencyProblems(version, {
    versionSource,
    lockSource,
    changelog,
  });
  if (problems.length) fail(`tag v${version} does not match the tree:\n- ${problems.join("\n- ")}`);
  console.log(`v${version}: FRAMEWORK_VERSION, framework.lock.json, and CHANGELOG.md agree`);
  process.exit(0);
}

if (args.notes !== null) {
  const version = stripV(args.notes);
  const notes = extractReleaseNotes(changelog, version);
  if (!notes) fail(`CHANGELOG.md has no entries for ${version}`);
  process.stdout.write(`${notes}\n`);
  process.exit(0);
}

const current = readFrameworkVersion(versionSource);
const pending = unreleasedBody(changelog);
const suggested = suggestBump(pending);
const suggestedVersion = bumpVersion(current, suggested);

if (args.suggest) {
  console.log(
    pending
      ? `Current ${current}; [Unreleased] suggests a ${suggested} bump → ${suggestedVersion}`
      : `Current ${current}; [Unreleased] is empty — nothing to release`
  );
  process.exit(0);
}

if (!args.target) {
  fail(
    `missing version. Usage: npm run release:framework -- <X.Y.Z|major|minor|patch> [--date YYYY-MM-DD] [--dry-run]\n` +
      `Suggestion from [Unreleased]: ${suggested} → ${suggestedVersion}`
  );
}

const version = ["major", "minor", "patch"].includes(args.target)
  ? bumpVersion(current, /** @type {"major"|"minor"|"patch"} */ (args.target))
  : args.target;
if (!parseSemver(version)) fail(`not a SemVer X.Y.Z version: ${version}`);
if (compareSemver(version, current) <= 0) {
  fail(`${version} is not higher than the current FRAMEWORK_VERSION ${current}`);
}
if (!pending) fail("[Unreleased] has no entries — nothing to release");

if (!args.dryRun) {
  const dirty = git("status", "--porcelain");
  if (dirty) fail(`working tree is not clean — commit or stash first:\n${dirty}`);
}
if (git("tag", "-l", `v${version}`)) fail(`tag v${version} already exists`);

const date = args.date ?? today();
let nextChangelog;
try {
  nextChangelog = releaseChangelog(changelog, { version, previous: current, date });
} catch (error) {
  fail(error.message);
}
const nextVersionSource = setFrameworkVersion(versionSource, version);
const nextLock = setLockVersion(lockSource, version);

const suggestionNote =
  version === suggestedVersion
    ? `(matches the suggested ${suggested} bump)`
    : `(note: [Unreleased] suggests a ${suggested} bump → ${suggestedVersion})`;
console.log(`Release ${current} → ${version} dated ${date} ${suggestionNote}`);

if (args.dryRun) {
  console.log("\nDry run — no files written. [Unreleased] entries to release:\n");
  console.log(pending);
  process.exit(0);
}

fs.writeFileSync(FILES.changelog, nextChangelog);
fs.writeFileSync(FILES.version, nextVersionSource);
fs.writeFileSync(FILES.lock, nextLock);
console.log("Updated CHANGELOG.md, app/version.js, framework.lock.json");

runNpm("manifest:framework");
runNpm("verify:framework");
runNpm("lint");
runNpm("test");

console.log(`
Release v${version} prepared. Review the diff, then:

  git commit -am "chore(release): v${version}"
  git tag -a "v${version}" -m "SMA1 Framework v${version}"
  git push origin v${version}   # forks sync by tag

To undo before committing: git checkout -- CHANGELOG.md app/version.js framework.lock.json framework-manifest.json`);
