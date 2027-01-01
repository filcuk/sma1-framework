/**
 * Pure helpers for `scripts/upgrade-forks.mjs` (framework maintainers only;
 * not part of the synced catalogue).
 */

import { bumpVersion, compareSemver, extractReleaseNotes, parseSemver } from "./release.mjs";

export const AGENT_MODES = ["auto", "needed", "always", "never"];
export const BUMPS = ["patch", "minor", "major", "none"];
export const BRANCH_PREFIX = "framework-migrate-v";

/** Keeps PR bodies well below GitHub's 65,536 character limit. */
const MAX_CHANGELOG_CHARS = 30_000;
const MAX_OUTPUT_CHARS = 4_000;

/** @param {string} version */
export const branchName = (version) => `${BRANCH_PREFIX}${version}`;

/**
 * @param {string[]} argv
 * @returns {{ version: string | null, only: string[], agent: string, bump: string, release: boolean, dryRun: boolean }}
 */
export function parseUpgradeArgs(argv) {
  /** @type {ReturnType<typeof parseUpgradeArgs>} */
  const args = {
    version: null, only: [], agent: "auto", bump: "patch", release: false, dryRun: false,
  };
  const upgradeOnly = [];
  for (let i = 0; i < argv.length; i += 1) {
    const [flag, inline] = argv[i].split(/=(.*)/s);
    if (["--version", "--agent", "--bump"].includes(flag)) upgradeOnly.push(flag);
    const value = () => {
      const next = inline ?? argv[++i];
      if (!next || next.startsWith("--")) throw new Error(`${flag} needs a value`);
      return next;
    };
    if (flag === "--dry-run" && inline === undefined) args.dryRun = true;
    else if (flag === "--release" && inline === undefined) args.release = true;
    else if (flag === "--version") args.version = value().replace(/^v/, "");
    else if (flag === "--agent") args.agent = value();
    else if (flag === "--bump") args.bump = value();
    else if (flag === "--only") {
      args.only = value().split(",").map((name) => name.trim()).filter(Boolean);
      if (!args.only.length) throw new Error("--only needs at least one fork name");
    } else throw new Error(`unknown argument: ${argv[i]}`);
  }
  if (args.version !== null && !parseSemver(args.version)) {
    throw new Error(`not a SemVer X.Y.Z version: ${args.version}`);
  }
  if (!AGENT_MODES.includes(args.agent)) {
    throw new Error(`--agent must be one of ${AGENT_MODES.join(", ")}`);
  }
  if (!BUMPS.includes(args.bump)) throw new Error(`--bump must be one of ${BUMPS.join(", ")}`);
  if (args.release && upgradeOnly.length) {
    throw new Error(`--release cannot be combined with ${upgradeOnly.join(", ")}`);
  }
  return args;
}

/**
 * Highest `vX.Y.Z` tag in `git ls-remote --tags --refs` output.
 * @param {string} lsRemote
 * @returns {string | null} version without the `v`
 */
export function latestTag(lsRemote) {
  const versions = [...lsRemote.matchAll(/refs\/tags\/v(\S+)$/gm)]
    .map((match) => match[1])
    .filter((version) => parseSemver(version));
  return versions.sort(compareSemver).at(-1) ?? null;
}

/**
 * Forks of `source` among the repositories returned by the discovery query.
 * @param {{ nameWithOwner: string, isArchived: boolean, defaultBranchRef: { name: string } | null, lock: { text?: string } | null }[]} nodes
 * @param {string} source owner/repo of the framework
 */
export function selectForks(nodes, source) {
  const forks = [];
  for (const node of nodes) {
    if (node.isArchived || node.nameWithOwner === source || !node.lock?.text) continue;
    let lock;
    try {
      lock = JSON.parse(node.lock.text);
    } catch {
      continue;
    }
    if (lock.source !== source || !parseSemver(lock.frameworkVersion)) continue;
    forks.push({
      repo: node.nameWithOwner,
      name: node.nameWithOwner.split("/")[1],
      base: node.defaultBranchRef?.name ?? "main",
      from: lock.frameworkVersion,
    });
  }
  return forks.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * @param {ReturnType<typeof selectForks>} forks
 * @param {string[]} only repo names or owner/repo; empty = all
 */
export function filterForks(forks, only) {
  if (!only.length) return forks;
  const matches = (fork, name) => fork.name === name || fork.repo === name;
  const unknown = only.filter((name) => !forks.some((fork) => matches(fork, name)));
  if (unknown.length) {
    throw new Error(
      `not a known fork: ${unknown.join(", ")} (found: ${forks.map((f) => f.name).join(", ")})`
    );
  }
  return forks.filter((fork) => only.some((name) => matches(fork, name)));
}

/**
 * Why a fork should be left alone, or `null` to upgrade it.
 * @param {{ from: string, to: string, branchExists: boolean }} state
 */
export function skipReason({ from, to, branchExists }) {
  const order = compareSemver(from, to);
  if (order === 0) return "up to date";
  if (order > 0) return `already newer (${from})`;
  if (branchExists) return `branch ${branchName(to)} already exists`;
  return null;
}

/**
 * @param {string} from
 * @param {string} to
 * @returns {"major" | "minor" | "patch"}
 */
export function jumpType(from, to) {
  const a = parseSemver(from);
  const b = parseSemver(to);
  if (!a || !b) throw new Error(`Not a SemVer X.Y.Z version: ${a ? to : from}`);
  if (a[0] !== b[0]) return "major";
  if (a[1] !== b[1]) return "minor";
  return "patch";
}

/**
 * Changelog sections after `from`, up to and including `to` (newest first).
 * @param {string} changelog
 * @param {string} from
 * @param {string} to
 */
export function changelogRange(changelog, from, to) {
  return [...changelog.matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)]
    .map((match) => match[1])
    .filter((version) => compareSemver(version, from) > 0 && compareSemver(version, to) <= 0)
    .map((version) => `## ${version}\n\n${extractReleaseNotes(changelog, version) ?? ""}`.trim())
    .join("\n\n");
}

/** @param {string} notes */
export const hasBreaking = (notes) => /\*\*Breaking\b/.test(notes);

/**
 * Reason to run the agent, or `null`.
 * @param {{ mode: string, jump: string, breaking: boolean, syncOk: boolean, newFailures: string[], pagesDiffer?: boolean }} state
 */
export function agentReason({ mode, jump, breaking, syncOk, newFailures, pagesDiffer }) {
  if (mode === "never") return null;
  if (!syncOk) return "sync failed";
  if (newFailures.length) return `new check failures: ${newFailures.join(", ")}`;
  if (pagesDiffer) return "pages look different";
  if (breaking) return "breaking changes in range";
  if (mode === "always") return "requested";
  if (mode === "auto" && jump !== "patch") return `${jump} upgrade`;
  return null;
}

/**
 * Checks that fail now but did not fail before the upgrade.
 * @param {{ name: string, ok: boolean }[]} before
 * @param {{ name: string, ok: boolean }[]} after
 */
export function newFailures(before, after) {
  return after
    .filter((check) => !check.ok && before.find((b) => b.name === check.name)?.ok !== false)
    .map((check) => check.name);
}

const APP_VERSION_RE = /export const APP_VERSION = "([^"]*)"/;

/**
 * @param {string} source `app/version.js`
 * @returns {string | null} `null` when missing or not SemVer
 */
export function readAppVersion(source) {
  const version = APP_VERSION_RE.exec(source)?.[1] ?? "";
  return parseSemver(version) ? version : null;
}

/**
 * @param {string} source `app/version.js`
 * @param {string} version
 */
export const setAppVersion = (source, version) =>
  source.replace(APP_VERSION_RE, `export const APP_VERSION = "${version}"`);

/**
 * App version for the upgrade PR. A version without a tag has not been
 * released yet, so it is kept and the upgrade ships with it.
 * @param {{ current: string | null, tags: string, bump: string }} state `tags`: `git ls-remote --tags` output
 * @returns {string | null}
 */
export function nextAppVersion({ current, tags, bump }) {
  if (!current || bump === "none" || !hasTag(tags, current)) return current;
  return bumpVersion(current, /** @type {"major" | "minor" | "patch"} */ (bump));
}

/**
 * @param {string} lsRemote `git ls-remote --tags` output
 * @param {string} version
 */
export const hasTag = (lsRemote, version) =>
  lsRemote.split(/\s+/).includes(`refs/tags/v${version}`);

/**
 * Most recently merged upgrade PR, or `null`.
 * @template {{ headRefName: string, mergedAt: string | null }} T
 * @param {T[]} prs
 * @returns {T | null}
 */
export function latestMergedUpgrade(prs) {
  return (
    prs
      .filter((pr) => pr.mergedAt && pr.headRefName.startsWith(BRANCH_PREFIX))
      .sort((a, b) => String(a.mergedAt).localeCompare(String(b.mergedAt)))
      .at(-1) ?? null
  );
}

/**
 * Why a merged upgrade should not be released, or `null` to release it.
 * @param {{
 *   version: string | null, tags: string,
 *   checks: { name: string, status: string, conclusion: string | null }[],
 * }} state `version` and `checks` of the merge commit
 */
export function releaseSkipReason({ version, tags, checks }) {
  if (!version) return "no SemVer APP_VERSION";
  if (hasTag(tags, version)) return `v${version} is already tagged`;
  const latest = latestTag(tags);
  if (!latest) return "no earlier version tag — create the first release by hand";
  if (compareSemver(version, latest) < 0) return `v${version} is older than the latest tag v${latest}`;
  if (!checks.length) return "no checks on the merge commit yet";
  const names = (list) => [...new Set(list.map((check) => check.name))].join(", ");
  const running = checks.filter((check) => check.status !== "completed");
  if (running.length) return `checks still running: ${names(running)}`;
  const failed = checks.filter(
    (check) => !["success", "neutral", "skipped"].includes(check.conclusion ?? "")
  );
  return failed.length ? `checks failed: ${names(failed)}` : null;
}

/**
 * Release title in the style of the fork's previous release
 * (`Stepper v1.2.0` → `Stepper v1.2.1`).
 * @param {{ name: string, tagName: string } | null} previous
 * @param {string} version
 */
export function releaseTitle(previous, version) {
  return previous?.name.includes(previous.tagName)
    ? previous.name.replace(previous.tagName, () => `v${version}`)
    : `v${version}`;
}

/**
 * Put the fork's own `APP_VERSION` back if something changed it.
 * @param {string} original `app/version.js` before the upgrade
 * @param {string} current
 */
export function restoreAppVersion(original, current) {
  const kept = APP_VERSION_RE.exec(original);
  return kept ? current.replace(APP_VERSION_RE, () => kept[0]) : current;
}

/**
 * Remove local paths (they contain the account name) from published text.
 * @param {string} text
 * @param {[dir: string, label: string][]} replacements most specific first
 */
export function redactPaths(text, replacements) {
  let out = text;
  for (const [dir, label] of replacements) {
    const pattern = dir
      .split(/[\\/]+/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("[\\\\/]+");
    out = out.replace(new RegExp(pattern, "gi"), () => label);
  }
  return out;
}

/** Stop bare `@name` text from notifying GitHub users; code spans are safe. */
export function neutralizeMentions(text) {
  return text
    .split(/(`[^`\n]*`)/)
    .map((part, i) => (i % 2 ? part : part.replace(/@(?=[a-z\d])/gi, "@\u200b")))
    .join("");
}

/**
 * Make changelog text safe in another repository: issue numbers would link to
 * the fork's issues and relative links to the fork's files.
 */
function portChangelog(notes, source, version) {
  const ported = notes
    .replace(/(^|[\s(])#(\d+)\b/gm, `$1\`${source}#$2\``)
    .replace(
      /\]\((?!https?:|mailto:|#)([^)\s]+)\)/g,
      `](https://github.com/${source}/blob/v${version}/$1)`
    );
  if (ported.length <= MAX_CHANGELOG_CHARS) return ported;
  const cut = ported.lastIndexOf("\n", MAX_CHANGELOG_CHARS);
  return `${ported.slice(0, cut)}\n\n_Truncated — see the full changelog linked above._`;
}

const bullets = (items) => items.map((item) => `- ${item.replace(/\s*\n\s*/g, " ")}`).join("\n");

/** @param {boolean | undefined} ok */
const mark = (ok) => (ok === undefined ? "–" : ok ? "✅" : "❌");

/**
 * @param {{
 *   source: string, from: string, to: string, notes: string,
 *   before: { name: string, ok: boolean, output: string }[],
 *   after: { name: string, ok: boolean, output: string }[],
 *   pages: { errors: string[], layout: string[] } | null,
 *   agent: { reason: string, ok: boolean, summary: string[], workarounds: string[], followUps: string[] } | null,
 *   superseded: number[],
 *   app: { from: string | null, to: string | null },
 * }} report
 */
export function prBody({ source, from, to, notes, before, after, pages, agent, superseded, app }) {
  const sections = [
    `Upgrades SMA1 Framework **${from} → ${to}** (${jumpType(from, to)}). ` +
      `[Full changelog](https://github.com/${source}/blob/v${to}/CHANGELOG.md)`,
  ];
  if (app.to) {
    sections.push(
      app.from === app.to
        ? `App version stays at **${app.to}**.`
        : `App version **${app.from} → ${app.to}**.`
    );
  }
  if (superseded.length) {
    sections.push(`Replaces ${superseded.map((n) => `#${n}`).join(", ")}, which can be closed.`);
  }

  const rows = after.map(
    (check) =>
      `| ${check.name} | ${mark(before.find((b) => b.name === check.name)?.ok)} | ${mark(check.ok)} |`
  );
  sections.push(`## Checks\n\n| Check | Before | After |\n| --- | --- | --- |\n${rows.join("\n")}`);
  for (const check of after.filter((c) => !c.ok)) {
    sections.push(
      `<details><summary>${check.name} output</summary>\n\n` +
        `~~~~text\n${check.output.slice(-MAX_OUTPUT_CHARS).trim()}\n~~~~\n\n</details>`
    );
  }

  const pageLines = [];
  if (!pages) pageLines.push("Not compared: no browser was available.");
  else if (!pages.errors.length && !pages.layout.length) {
    pageLines.push("No new errors or large layout changes on load, compared with the old version.");
  } else {
    if (pages.errors.length) pageLines.push(`❌ New errors:\n\n${bullets(pages.errors)}`);
    if (pages.layout.length) {
      pageLines.push(`⚠️ Different from the old version. Check these in a browser:\n\n${bullets(pages.layout)}`);
    }
  }
  sections.push(`## Pages\n\n${pageLines.join("\n\n")}`);

  if (!agent) {
    sections.push("## App changes\n\nNone. Framework files were synced by script.");
  } else {
    const intro = agent.ok
      ? `An agent reviewed this upgrade (${agent.reason}).`
      : `⚠️ The agent did not finish (${agent.reason}). Review the app code by hand.`;
    sections.push(
      `## App changes\n\n${intro}` + (agent.summary.length ? `\n\n${bullets(agent.summary)}` : "")
    );
    if (agent.workarounds.length) {
      sections.push(
        `## Local code the framework may now cover\n\nNot changed.\n\n${bullets(agent.workarounds)}`
      );
    }
    if (agent.followUps.length) sections.push(`## To check\n\n${bullets(agent.followUps)}`);
  }

  if (notes) {
    sections.push(
      `<details><summary>Changelog ${from} → ${to}</summary>\n\n` +
        `${portChangelog(notes, source, to)}\n\n</details>`
    );
  }
  return `${neutralizeMentions(sections.join("\n\n"))}\n`;
}

/**
 * @param {string} template
 * @param {Record<string, string>} values
 */
export function fillTemplate(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`No value for {{${key}}}`);
    return values[key];
  });
}
