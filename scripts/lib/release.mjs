/**
 * Pure helpers for `scripts/release-framework.mjs` (framework maintainers only;
 * not part of the synced catalogue).
 */

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const VERSION_RE = /export const FRAMEWORK_VERSION = "([^"]+)";/;
const UNRELEASED_HEADING = "## [Unreleased]";

/**
 * @param {string} version
 * @returns {[number, number, number] | null}
 */
export function parseSemver(version) {
  const match = SEMVER.exec(String(version ?? "").trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * @param {string} a
 * @param {string} b
 * @returns {number} negative when a < b, 0 when equal, positive when a > b
 */
export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) throw new Error(`Not a SemVer X.Y.Z version: ${pa ? b : a}`);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

/**
 * @param {string} version
 * @param {"major" | "minor" | "patch"} kind
 */
export function bumpVersion(version, kind) {
  const parts = parseSemver(version);
  if (!parts) throw new Error(`Not a SemVer X.Y.Z version: ${version}`);
  const [major, minor, patch] = parts;
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/**
 * Suggest a SemVer bump from `[Unreleased]` entries: `**Breaking` → major,
 * an `### Added` section → minor, anything else → patch.
 * @param {string} unreleasedBody
 * @returns {"major" | "minor" | "patch"}
 */
export function suggestBump(unreleasedBody) {
  const body = String(unreleasedBody ?? "");
  if (/\*\*Breaking\b/.test(body)) return "major";
  if (/^### Added\s*$/m.test(body)) return "minor";
  return "patch";
}

/** @param {string} text */
const toLf = (text) => String(text).replace(/\r\n/g, "\n");

/** Restore CRLF when the original file used it. */
function restoreEol(original, next) {
  return original.includes("\r\n") ? next.replace(/\n/g, "\r\n") : next;
}

/**
 * Split a changelog around its `[Unreleased]` section.
 * @param {string} changelog
 */
function splitUnreleased(changelog) {
  const text = toLf(changelog);
  const start = text.indexOf(`${UNRELEASED_HEADING}\n`);
  if (start < 0) throw new Error("CHANGELOG.md has no `## [Unreleased]` heading");
  const bodyStart = start + UNRELEASED_HEADING.length + 1;
  const next = text.indexOf("\n## [", bodyStart - 1);
  const bodyEnd = next < 0 ? text.length : next + 1;
  return {
    text,
    before: text.slice(0, start),
    body: text.slice(bodyStart, bodyEnd),
    after: text.slice(bodyEnd),
  };
}

/**
 * Body text of the `[Unreleased]` section (trimmed).
 * @param {string} changelog
 */
export function unreleasedBody(changelog) {
  return splitUnreleased(changelog).body.trim();
}

/**
 * Body text of a released `## [version]` section (trimmed), or `null`.
 * @param {string} changelog
 * @param {string} version
 */
export function extractReleaseNotes(changelog, version) {
  const text = toLf(changelog);
  const escaped = version.replace(/\./g, "\\.");
  const heading = new RegExp(`^## \\[${escaped}\\][^\\n]*\\n`, "m").exec(text);
  if (!heading) return null;
  const bodyStart = heading.index + heading[0].length;
  const next = text.indexOf("\n## [", bodyStart - 1);
  // Stop before the footer link references when this is the last section.
  let body = text.slice(bodyStart, next < 0 ? text.length : next + 1);
  body = body.replace(/\n\[[^\]\n]+\]: \S+[\s\S]*$/, "\n");
  return body.trim();
}

/**
 * Move `[Unreleased]` entries into `## [version] - date`, leave an empty
 * `[Unreleased]`, and update the footer compare links.
 * @param {string} changelog
 * @param {{ version: string, previous: string, date: string }} release
 * @returns {string}
 */
export function releaseChangelog(changelog, { version, previous, date }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Release date must be YYYY-MM-DD: ${date}`);
  }
  const { before, body, after } = splitUnreleased(changelog);
  if (!body.trim()) {
    throw new Error("`[Unreleased]` has no entries — nothing to release");
  }
  if (new RegExp(`^## \\[${version.replace(/\./g, "\\.")}\\]`, "m").test(after)) {
    throw new Error(`CHANGELOG.md already has a ${version} section`);
  }

  let next =
    `${before}${UNRELEASED_HEADING}\n\n## [${version}] - ${date}\n\n` +
    `${body.trim()}\n\n${after}`;

  const unreleasedLink = /^\[Unreleased\]: (\S+)\/compare\/v([^.\s]+\.[^.\s]+\.[^.\s]+)\.\.\.HEAD$/m;
  const link = unreleasedLink.exec(next);
  if (!link) {
    throw new Error("CHANGELOG.md has no `[Unreleased]: …/compare/vX.Y.Z...HEAD` link");
  }
  const [, base, linkedFrom] = link;
  if (linkedFrom !== previous) {
    throw new Error(
      `[Unreleased] link compares from v${linkedFrom}, but FRAMEWORK_VERSION is ${previous}`
    );
  }
  next = next.replace(
    link[0],
    `[Unreleased]: ${base}/compare/v${version}...HEAD\n` +
      `[${version}]: ${base}/compare/v${previous}...v${version}`
  );
  return restoreEol(changelog, next);
}

/**
 * @param {string} source `app/version.js`
 * @returns {string}
 */
export function readFrameworkVersion(source) {
  const match = VERSION_RE.exec(source);
  if (!match) throw new Error("Could not parse FRAMEWORK_VERSION from app/version.js");
  return match[1];
}

/**
 * @param {string} source `app/version.js`
 * @param {string} version
 */
export function setFrameworkVersion(source, version) {
  readFrameworkVersion(source);
  return source.replace(VERSION_RE, `export const FRAMEWORK_VERSION = "${version}";`);
}

/**
 * @param {string} source `framework.lock.json`
 * @param {string} version
 */
export function setLockVersion(source, version) {
  const pattern = /("frameworkVersion"\s*:\s*)"[^"]*"/;
  if (!pattern.test(source)) {
    throw new Error("framework.lock.json has no frameworkVersion field");
  }
  return source.replace(pattern, `$1"${version}"`);
}

/**
 * Problems that make `version` unsafe to publish from this tree (empty when
 * consistent): FRAMEWORK_VERSION, framework.lock.json, and a CHANGELOG
 * section with entries must all match.
 * @param {string} version
 * @param {{ versionSource: string, lockSource: string, changelog: string }} files
 * @returns {string[]}
 */
export function releaseConsistencyProblems(version, { versionSource, lockSource, changelog }) {
  const problems = [];
  if (!parseSemver(version)) {
    return [`tag version is not SemVer X.Y.Z: ${version}`];
  }
  const framework = readFrameworkVersion(versionSource);
  if (framework !== version) {
    problems.push(`app/version.js FRAMEWORK_VERSION is ${framework}, expected ${version}`);
  }
  let lockVersion = null;
  try {
    lockVersion = JSON.parse(lockSource).frameworkVersion ?? null;
  } catch {
    problems.push("framework.lock.json is not valid JSON");
  }
  if (lockVersion !== null && lockVersion !== version) {
    problems.push(`framework.lock.json frameworkVersion is ${lockVersion}, expected ${version}`);
  }
  const notes = extractReleaseNotes(changelog, version);
  if (notes === null) problems.push(`CHANGELOG.md has no ## [${version}] section`);
  else if (!notes) problems.push(`CHANGELOG.md ## [${version}] section is empty`);
  return problems;
}
