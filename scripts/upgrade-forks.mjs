/**
 * Upgrade every fork to a framework release and open a PR in each, then release
 * the merged upgrades (maintainers only — not synced to forks).
 *
 * Usage:
 *   npm run upgrade:forks -- [--version X.Y.Z] [--only a,b] [--agent MODE] [--bump PART] [--dry-run]
 *   npm run upgrade:forks -- --release [--only a,b] [--dry-run]
 *
 *   --version  Released tag to upgrade to (default: the latest vX.Y.Z tag)
 *   --only     Comma-separated fork names (default: all forks found on GitHub)
 *   --agent    auto    patch upgrades as `needed`, minor / major as `always` (default)
 *              needed  only when sync or checks fail, or the range has breaking changes
 *              always  review the changelog against the app every time
 *              never   script only
 *   --bump     patch (default) | minor | major | none: raise each fork's APP_VERSION;
 *              a version that has no tag yet is kept
 *   --release  After merging: tag each merged upgrade with its APP_VERSION and create
 *              the GitHub release, once the checks on the merge commit have passed
 *   --dry-run  Do everything locally, push nothing, keep the clones
 *
 * Compares each fork's pages in headless Chromium before and after the sync.
 * Works in fresh clones under the temp folder, using the current `gh`, `git`,
 * and `claude` logins. Forks are repositories of the signed-in account whose
 * `framework.lock.json` names this framework as `source`.
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { capturePages, comparePages, launchBrowser } from "./lib/page-compare.mjs";
import {
  BRANCH_PREFIX,
  agentReason,
  branchName,
  changelogRange,
  fillTemplate,
  filterForks,
  hasBreaking,
  jumpType,
  latestMergedUpgrade,
  latestTag,
  newFailures,
  nextAppVersion,
  parseUpgradeArgs,
  prBody,
  readAppVersion,
  redactPaths,
  releaseSkipReason,
  releaseTitle,
  restoreAppVersion,
  selectForks,
  setAppVersion,
  skipReason,
} from "./lib/upgrade.mjs";

const SOURCE = "filcuk/sma1-framework";
const CONCURRENCY = 3;
const COMMAND_TIMEOUT_MS = 10 * 60_000;
const AGENT_TIMEOUT_MS = 40 * 60_000;

/** Not in the manifest, so sync does not refresh them. */
const TOOLING = [
  "scripts/sync-framework.mjs",
  "scripts/verify-framework.mjs",
  "scripts/lib/framework-resolve.mjs",
  "scripts/lib/framework-catalogue.mjs",
];
const CHECKS = ["lint", "test", "verify:framework"];

const AGENT_COMMANDS = [
  "npm run lint:*",
  "npm test:*",
  "npm run test:*",
  "npm run sync:framework:*",
  "npm run verify:framework:*",
  "git status:*",
  "git diff:*",
  "git rm:*",
];
/** A headless session gets either shell depending on the machine, so allow both. */
const AGENT_TOOLS = [
  "Read",
  "Glob",
  "Grep",
  "Edit(./**)",
  ...["Bash", "PowerShell"].flatMap((shell) => AGENT_COMMANDS.map((c) => `${shell}(${c})`)),
];
const stringList = { type: "array", items: { type: "string" } };
const AGENT_SCHEMA = {
  type: "object",
  properties: { summary: stringList, workarounds: stringList, followUps: stringList },
  required: ["summary", "workarounds", "followUps"],
  additionalProperties: false,
};

const DISCOVERY_QUERY = `query($endCursor: String) {
  viewer {
    repositories(first: 100, after: $endCursor, ownerAffiliations: OWNER) {
      pageInfo { hasNextPage endCursor }
      nodes {
        nameWithOwner
        isArchived
        defaultBranchRef { name }
        lock: object(expression: "HEAD:framework.lock.json") { ... on Blob { text } }
      }
    }
  }
}`;

const PROMPT_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "lib",
  "upgrade-agent-prompt.md"
);

/** Kill a process and its children. */
function killTree(child) {
  if (process.platform === "win32") {
    spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGKILL");
  }
}

/**
 * Run a command; never rejects. `output` is stdout and stderr interleaved.
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, input?: string, timeout?: number, shell?: boolean }} [options]
 * @returns {Promise<{ ok: boolean, stdout: string, output: string }>}
 */
function run(command, args, { cwd, input = "", timeout = COMMAND_TIMEOUT_MS, shell = false } = {}) {
  return new Promise((resolve) => {
    const env = { ...process.env, NO_COLOR: "1", GIT_TERMINAL_PROMPT: "0" };
    delete env.FORCE_COLOR;
    delete env.CLAUDECODE; // allow starting `claude` from inside a Claude session
    const child = shell
      ? spawn([command, ...args].join(" "), { cwd, env, shell: true })
      : spawn(command, args, { cwd, env });

    let stdout = "";
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (text) => {
      stdout += text;
      output += text;
    });
    child.stderr.setEncoding("utf8").on("data", (text) => {
      output += text;
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input);

    const timer = setTimeout(() => {
      output += `\nTimed out after ${Math.round(timeout / 60_000)} minutes.`;
      killTree(child);
    }, timeout);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ ok: false, stdout, output: `${output}${error.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, stdout, output });
    });
  });
}

/** Like `run`, but throws on failure and returns stdout. */
async function must(command, args, options) {
  const result = await run(command, args, options);
  if (!result.ok) {
    throw new Error(`${command} ${args.slice(0, 3).join(" ")} failed: ${result.output.trim()}`);
  }
  return result.stdout;
}

/** npm is a `.cmd` on Windows, so it needs a shell; pass only fixed arguments. */
const npm = (args, cwd) => run("npm", args, { cwd, shell: true });

async function discoverForks() {
  const pages = JSON.parse(
    await must("gh", ["api", "graphql", "--paginate", "--slurp", "-f", `query=${DISCOVERY_QUERY}`])
  );
  return selectForks(
    pages.flatMap((page) => page.data.viewer.repositories.nodes),
    SOURCE
  );
}

async function installDependencies(cwd) {
  const pkg = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
  if (fs.existsSync(path.join(cwd, "package-lock.json"))) {
    return npm(["ci", "--ignore-scripts", "--no-audit", "--no-fund"], cwd);
  }
  if (pkg.dependencies || pkg.devDependencies) {
    return npm(
      ["install", "--no-package-lock", "--ignore-scripts", "--no-audit", "--no-fund"],
      cwd
    );
  }
  return { ok: true, stdout: "", output: "" };
}

/** Run the checks this fork has, side by side. */
async function runChecks(cwd) {
  const { scripts = {} } = JSON.parse(fs.readFileSync(path.join(cwd, "package.json"), "utf8"));
  return Promise.all(
    CHECKS.filter((name) => scripts[name]).map(async (name) => {
      const { ok, output } = await npm(["run", name], cwd);
      return { name, ok, output };
    })
  );
}

function refreshTooling(upstream, cwd) {
  for (const file of TOOLING) {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.copyFileSync(path.join(upstream, file), path.join(cwd, file));
  }
}

/** `--from` alone would leave the old version in the lock, so pass both. */
const sync = (cwd, upstream, version) =>
  run(
    process.execPath,
    ["scripts/sync-framework.mjs", "--version", version, "--from", upstream, "--prune"],
    { cwd }
  );

/** @returns {Promise<{ ok: boolean, summary: string[], workarounds: string[], followUps: string[], output: string }>} */
async function runAgent(cwd, prompt) {
  const result = await run(
    "claude",
    [
      "--print",
      "--output-format", "json",
      "--json-schema", JSON.stringify(AGENT_SCHEMA),
      "--permission-mode", "dontAsk",
      "--strict-mcp-config",
      "--no-session-persistence",
      "--allowedTools", ...AGENT_TOOLS,
    ],
    { cwd, input: prompt, timeout: AGENT_TIMEOUT_MS }
  );
  const empty = { summary: [], workarounds: [], followUps: [] };
  try {
    const reply = JSON.parse(result.stdout);
    const report = reply.structured_output;
    const ok = result.ok && !reply.is_error && Boolean(report);
    return { ...empty, ...report, ok, output: result.output };
  } catch {
    return { ...empty, ok: false, output: result.output };
  }
}

/**
 * @param {{ repo: string, name: string, base: string, from: string }} fork
 * @param {{ to: string, mode: string, bump: string, dryRun: boolean, work: string, upstream: string, changelog: string, browser: import("playwright").Browser | null }} context
 */
async function upgradeFork(fork, { to, mode, bump, dryRun, work, upstream, changelog, browser }) {
  const { repo, name, base, from } = fork;
  const branch = branchName(to);
  const url = `https://github.com/${repo}.git`;
  const say = (text) => console.log(`[${name}] ${text}`);
  const result = { name, from, to, app: "–", agent: "no", checks: "–", outcome: "", failed: false };

  const [heads, tags] = await Promise.all([
    must("git", ["ls-remote", "--heads", url, branch]),
    must("git", ["ls-remote", "--tags", "--refs", url]),
  ]);
  const skip = skipReason({ from, to, branchExists: Boolean(heads.trim()) });
  if (skip) return { ...result, outcome: `skipped: ${skip}` };

  const cwd = path.join(work, name);
  const logFile = path.join(work, `${name}.log`);
  const log = (title, text) => fs.appendFileSync(logFile, `\n===== ${title}\n${text}\n`);
  const fail = (outcome) => ({ ...result, outcome: `${outcome} (see ${logFile})`, failed: true });

  say(`cloning, then checking the current state (${from})`);
  await must("git", [
    "clone", "--quiet", "--depth", "1", "--branch", base,
    "--config", "core.autocrlf=false", url, cwd,
  ]);
  fs.appendFileSync(path.join(cwd, ".git", "info", "exclude"), "\nnode_modules/\n");
  await must("git", ["switch", "--quiet", "--create", branch], { cwd });
  const versionFile = path.join(cwd, "app", "version.js");
  let originalVersion = fs.readFileSync(versionFile, "utf8");

  const install = await installDependencies(cwd);
  log("install", install.output);
  if (!install.ok) return fail("npm install failed");
  const before = await runChecks(cwd);
  for (const check of before) log(`before: ${check.name}`, check.output);
  const pagesBefore = browser && (await capturePages(browser, cwd));
  const checkPages = async (title) => {
    if (!pagesBefore) return null;
    const found = comparePages(pagesBefore, await capturePages(browser, cwd));
    log(`${title}: pages`, [...found.errors, ...found.layout].join("\n") || "no differences");
    return found;
  };

  const appFrom = readAppVersion(originalVersion);
  const appTo = nextAppVersion({ current: appFrom, tags, bump });
  if (appTo && appTo !== appFrom) {
    originalVersion = setAppVersion(originalVersion, appTo);
    fs.writeFileSync(versionFile, originalVersion);
  }
  if (appTo) result.app = appTo === appFrom ? appTo : `${appFrom} → ${appTo}`;

  say(`syncing ${from} → ${to}`);
  refreshTooling(upstream, cwd);
  let synced = await sync(cwd, upstream, to);
  log("sync", synced.output);
  let after = synced.ok ? await runChecks(cwd) : [];
  for (const check of after) log(`after sync: ${check.name}`, check.output);
  let pages = synced.ok ? await checkPages("after sync") : null;

  const notes = changelogRange(changelog, from, to);
  const reason = agentReason({
    mode,
    jump: jumpType(from, to),
    breaking: hasBreaking(notes),
    syncOk: synced.ok,
    newFailures: newFailures(before, after),
    pagesDiffer: Boolean(pages && (pages.errors.length || pages.layout.length)),
  });
  let agent = null;
  if (reason) {
    say(`agent working (${reason})`);
    const failures = after
      .filter((check) => !check.ok)
      .map((check) => `\n$ npm run ${check.name}\n${check.output.slice(-6000)}`);
    const differences = [...(pages?.errors ?? []), ...(pages?.layout ?? [])];
    if (differences.length) {
      failures.push(`\nPages before and after the sync, in a browser:\n${differences.join("\n")}`);
    }
    const prompt = fillTemplate(fs.readFileSync(PROMPT_PATH, "utf8"), {
      from,
      to,
      reason,
      upstream: upstream.replaceAll("\\", "/"),
      status: [synced.output.trim(), ...failures].join("\n"),
      notes,
    });
    agent = { reason, ...(await runAgent(cwd, prompt)) };
    log("agent", agent.output);
    result.agent = agent.ok ? "yes" : "incomplete";

    // Framework files and tooling always come from the release, whatever the agent did.
    refreshTooling(upstream, cwd);
    synced = await sync(cwd, upstream, to);
    log("sync after agent", synced.output);
    if (synced.ok) {
      const current = fs.readFileSync(versionFile, "utf8");
      fs.writeFileSync(versionFile, restoreAppVersion(originalVersion, current));
      after = await runChecks(cwd);
      for (const check of after) log(`after agent: ${check.name}`, check.output);
      pages = await checkPages("after agent");
    }
  }
  if (!synced.ok) return fail(`sync failed: ${synced.output.trim().split("\n").at(-1)}`);

  const failing = after.filter((check) => !check.ok).map((check) => check.name);
  if (pages?.errors.length) failing.push("page errors");
  result.checks = failing.length ? `failing: ${failing.join(", ")}` : "pass";
  if (pages?.layout.length) result.checks += `, ${pages.layout.length} page change(s) to look at`;
  const draft = failing.length > 0 || agent?.ok === false;

  const openPrs = JSON.parse(
    await must("gh", ["pr", "list", "-R", repo, "--state", "open", "--json", "number,headRefName"])
  );
  const redactions = [[cwd, "."], [upstream, "sma1-framework"], [work, "<temp>"], [os.homedir(), "~"]];
  const body = redactPaths(
    prBody({
      source: SOURCE, from, to, notes, before, after, pages, agent,
      app: { from: appFrom, to: appTo },
      superseded: openPrs
        .filter((pr) => pr.headRefName.startsWith(BRANCH_PREFIX))
        .map((pr) => pr.number),
    }),
    redactions
  );
  const bodyFile = path.join(work, `${name}.pr.md`);
  fs.writeFileSync(bodyFile, body);

  const title = `chore(framework): upgrade SMA1 Framework to v${to}`;
  const details = [`- Sync framework files and tooling from v${from} to v${to}`];
  if (agent?.summary.length) details.push("- Adapt app code to the new framework version");
  if (appTo !== appFrom) details.push(`- Bump the app version from ${appFrom} to ${appTo}`);
  await must("git", ["add", "--all"], { cwd });
  await must("git", ["commit", "--quiet", "--file", "-"], {
    cwd,
    input: `${title}\n\n${details.join("\n")}\n`,
  });

  if (dryRun) return { ...result, outcome: `dry run${draft ? " (would be draft)" : ""}: ${cwd}` };

  say("pushing and opening the PR");
  await must("git", ["push", "--quiet", "--set-upstream", "origin", branch], { cwd });
  const created = await must("gh", [
    "pr", "create", "-R", repo, "--base", base, "--head", branch,
    "--title", title, "--body-file", bodyFile, ...(draft ? ["--draft"] : []),
  ]);
  return { ...result, outcome: `${draft ? "draft " : ""}${created.trim()}` };
}

/**
 * Tag the fork's latest merged upgrade with its `APP_VERSION` and create the
 * GitHub release. Tags the merge commit, not whatever `main` is now.
 * @param {{ repo: string, name: string }} fork
 * @param {{ dryRun: boolean }} options
 * @returns {Promise<{ name: string, outcome: string, failed: boolean }>}
 */
async function releaseFork({ repo, name }, { dryRun }) {
  const done = (outcome) => ({ name, outcome, failed: false });
  const ghJson = async (...args) => JSON.parse(await must("gh", args));

  const prs = await ghJson(
    "pr", "list", "-R", repo, "--state", "all", "--limit", "100",
    "--json", "number,state,headRefName,mergedAt,mergeCommit"
  );
  const open = prs.find((pr) => pr.state === "OPEN" && pr.headRefName.startsWith(BRANCH_PREFIX));
  const note = open ? ` (#${open.number} is still open)` : "";
  const merged = latestMergedUpgrade(prs);
  if (!merged) return done(`skipped: no merged upgrade PR${note}`);

  const sha = merged.mergeCommit.oid;
  const [versionSource, tags, { check_runs: checks }, releases] = await Promise.all([
    must("gh", [
      "api", "-H", "Accept: application/vnd.github.raw+json",
      `repos/${repo}/contents/app/version.js?ref=${sha}`,
    ]),
    must("git", ["ls-remote", "--tags", "--refs", `https://github.com/${repo}.git`]),
    ghJson("api", `repos/${repo}/commits/${sha}/check-runs?per_page=100`),
    ghJson("release", "list", "-R", repo, "--limit", "1", "--json", "name,tagName,isPrerelease"),
  ]);
  const version = readAppVersion(versionSource);
  const skip = releaseSkipReason({ version, tags, checks });
  if (skip) return done(`skipped: ${skip}${note}`);

  const previous = releases[0] ?? null;
  const title = releaseTitle(previous, version);
  const kind = previous?.isPrerelease ? "pre-release" : "release";
  if (dryRun) {
    return done(`dry run: would tag ${sha.slice(0, 7)} (#${merged.number}) as v${version}, ${kind} "${title}"`);
  }
  const created = await must("gh", [
    "release", "create", `v${version}`, "-R", repo, "--target", sha,
    "--title", title, "--generate-notes", ...(previous?.isPrerelease ? ["--prerelease"] : []),
  ]);
  return done(`${kind} ${created.trim()}`);
}

async function releaseForks(forks, args) {
  console.log(`Releasing merged upgrades in ${forks.length} fork(s)${args.dryRun ? ", dry run" : ""}\n`);
  const results = await mapLimit(forks, CONCURRENCY, async (fork) => {
    try {
      return await releaseFork(fork, args);
    } catch (error) {
      return { name: fork.name, outcome: `error: ${error.message}`, failed: true };
    }
  });
  for (const r of results) console.log(`${r.name}\n  ${r.outcome}`);
  if (results.some((r) => r.failed)) process.exitCode = 1;
}

/** Run `task` over `items`, at most `limit` at a time, keeping order. */
async function mapLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function main() {
  const args = parseUpgradeArgs(process.argv.slice(2));
  if (args.release) return releaseForks(filterForks(await discoverForks(), args.only), args);

  const url = `https://github.com/${SOURCE}.git`;
  const [allForks, tags] = await Promise.all([
    discoverForks(),
    must("git", ["ls-remote", "--tags", "--refs", url]),
  ]);
  const forks = filterForks(allForks, args.only);
  const to = args.version ?? latestTag(tags);
  if (!to || !tags.split(/\s+/).includes(`refs/tags/v${to}`)) {
    throw new Error(`tag v${to} is not on GitHub — push the release tag first`);
  }
  console.log(
    `SMA1 Framework v${to} → ${forks.length} fork(s), agent: ${args.agent}${args.dryRun ? ", dry run" : ""}`
  );

  const tmp = fs.realpathSync.native(os.tmpdir());
  const work = fs.mkdtempSync(path.join(tmp, "sma1-upgrade-"));
  const upstream = path.join(work, "_framework");
  await must("git", [
    "-c", "advice.detachedHead=false", "clone", "--quiet", "--depth", "1",
    "--branch", `v${to}`, "--config", "core.autocrlf=false", url, upstream,
  ]);
  const browser = await launchBrowser();
  if (!browser) console.warn("No browser: pages will not be compared (npx playwright install chromium)");
  const context = {
    to, mode: args.agent, bump: args.bump, dryRun: args.dryRun, work, upstream, browser,
    changelog: fs.readFileSync(path.join(upstream, "CHANGELOG.md"), "utf8"),
  };

  const results = await mapLimit(forks, CONCURRENCY, async (fork) => {
    try {
      return await upgradeFork(fork, context);
    } catch (error) {
      return {
        name: fork.name, from: fork.from, to, app: "–", agent: "–", checks: "–",
        outcome: `error: ${error.message}`, failed: true,
      };
    }
  });

  await browser?.close();

  console.log("");
  for (const r of results) {
    console.log(`${r.name}  ${r.from} → ${r.to}  app: ${r.app}  agent: ${r.agent}  checks: ${r.checks}\n  ${r.outcome}`);
  }

  const failed = results.some((r) => r.failed);
  if (args.dryRun || failed) console.log(`\nClones, logs and PR texts kept in ${work}`);
  else fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`upgrade:forks: ${error.message}`);
  process.exitCode = 1;
});
