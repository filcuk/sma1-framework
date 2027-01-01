import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agentReason,
  changelogRange,
  fillTemplate,
  filterForks,
  hasBreaking,
  jumpType,
  latestMergedUpgrade,
  latestTag,
  neutralizeMentions,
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
} from "../scripts/lib/upgrade.mjs";

const SOURCE = "filcuk/sma1-framework";
const CHANGELOG = `# Changelog

## [Unreleased]

- Not released.

## [1.1.0] - 2027-01-01

### Fixed

- Highlight (#90), see [file](app/components/file.js).

## [1.0.0] - 2026-12-31

- **Breaking:** renamed.

## [0.13.2] - 2026-08-01

- Old.

[Unreleased]: https://github.com/${SOURCE}/compare/v1.1.0...HEAD
`;

const node = (name, lock, extra = {}) => ({
  nameWithOwner: name,
  isArchived: false,
  defaultBranchRef: { name: "main" },
  lock: lock && { text: typeof lock === "string" ? lock : JSON.stringify(lock) },
  ...extra,
});

describe("parseUpgradeArgs", () => {
  it("has safe defaults", () => {
    assert.deepEqual(parseUpgradeArgs([]), {
      version: null, only: [], agent: "auto", bump: "patch", release: false, dryRun: false,
    });
  });
  it("parses every option, in both value styles", () => {
    assert.deepEqual(
      parseUpgradeArgs(["--version", "v1.2.3", "--only=a, b", "--agent", "needed", "--bump", "minor", "--dry-run"]),
      { version: "1.2.3", only: ["a", "b"], agent: "needed", bump: "minor", release: false, dryRun: true }
    );
    assert.ok(parseUpgradeArgs(["--release", "--only", "a", "--dry-run"]).release);
  });
  it("rejects mistakes instead of running for real", () => {
    for (const argv of [["--dryrun"], ["--dry-run=false"], ["--agent", "maybe"], ["--version", "1.2"],
      ["--only"], ["--only", "--dry-run"], ["--only", ","], ["a"], ["--bump", "big"],
      ["--release=no"], ["--release", "--version", "1.2.3"], ["--bump=minor", "--release"]]) {
      assert.throws(() => parseUpgradeArgs(argv), undefined, argv.join(" "));
    }
  });
});

describe("fork selection", () => {
  const lock = { source: SOURCE, frameworkVersion: "1.0.0" };
  const forks = selectForks(
    [
      node("me/b", lock),
      node("me/a", lock, { defaultBranchRef: { name: "trunk" } }),
      node(SOURCE, lock),
      node("me/archived", lock, { isArchived: true }),
      node("me/other", { ...lock, source: "x/y" }),
      node("me/broken", "{"),
      node("me/none", null),
    ],
    SOURCE
  );
  it("keeps only live forks of this framework", () => {
    assert.deepEqual(forks, [
      { repo: "me/a", name: "a", base: "trunk", from: "1.0.0" },
      { repo: "me/b", name: "b", base: "main", from: "1.0.0" },
    ]);
  });
  it("filters by name and rejects unknown names", () => {
    assert.deepEqual(filterForks(forks, ["me/b"]).map((f) => f.name), ["b"]);
    assert.equal(filterForks(forks, []).length, 2);
    assert.throws(() => filterForks(forks, ["a", "typo"]), /typo/);
  });
  it("finds the latest tag numerically", () => {
    const refs = ["v0.9.0", "v0.15.1", "v1.0.0-rc.1", "v0.10.0"];
    assert.equal(latestTag(refs.map((t) => `abc\trefs/tags/${t}`).join("\n")), "0.15.1");
    assert.equal(latestTag(""), null);
  });
  it("skips forks that need nothing", () => {
    assert.equal(skipReason({ from: "1.0.0", to: "1.0.0", branchExists: false }), "up to date");
    assert.match(skipReason({ from: "1.1.0", to: "1.0.0", branchExists: false }), /newer/);
    assert.match(skipReason({ from: "1.0.0", to: "1.1.0", branchExists: true }), /already exists/);
    assert.equal(skipReason({ from: "1.0.0", to: "1.1.0", branchExists: false }), null);
  });
});

describe("agent decision", () => {
  const clean = { breaking: false, syncOk: true, newFailures: [] };
  it("classifies the jump", () => {
    assert.equal(jumpType("1.0.0", "1.0.4"), "patch");
    assert.equal(jumpType("1.0.0", "1.1.0"), "minor");
    assert.equal(jumpType("0.13.2", "1.1.0"), "major");
  });
  it("auto reviews minor and major upgrades but not clean patches", () => {
    assert.equal(agentReason({ ...clean, mode: "auto", jump: "patch" }), null);
    assert.ok(agentReason({ ...clean, mode: "auto", jump: "minor" }));
    assert.ok(agentReason({ ...clean, mode: "auto", jump: "major" }));
  });
  it("needed runs only on failures or breaking changes", () => {
    const state = { ...clean, mode: "needed", jump: "major" };
    assert.equal(agentReason(state), null);
    assert.ok(agentReason({ ...state, syncOk: false }));
    assert.ok(agentReason({ ...state, newFailures: ["test"] }));
    assert.ok(agentReason({ ...state, breaking: true }));
    assert.ok(agentReason({ ...state, pagesDiffer: true }));
  });
  it("always and never are absolute", () => {
    assert.ok(agentReason({ ...clean, mode: "always", jump: "patch" }));
    assert.equal(
      agentReason({ mode: "never", jump: "major", breaking: true, syncOk: false, newFailures: ["lint"] }),
      null
    );
  });
  it("ignores failures that predate the upgrade", () => {
    const before = [{ name: "lint", ok: false }, { name: "test", ok: true }];
    const after = [{ name: "lint", ok: false }, { name: "test", ok: false }];
    assert.deepEqual(newFailures(before, after), ["test"]);
  });
});

describe("changelogRange", () => {
  it("covers every version after `from` up to `to`", () => {
    const notes = changelogRange(CHANGELOG, "0.13.2", "1.1.0");
    assert.deepEqual(notes.match(/^## .+$/gm), ["## 1.1.0", "## 1.0.0"]);
    assert.ok(hasBreaking(notes));
    assert.doesNotMatch(notes, /Not released|Old/);
    assert.ok(!hasBreaking(changelogRange(CHANGELOG, "1.0.0", "1.1.0")));
  });
});

describe("published text", () => {
  const check = (name, ok, output = "") => ({ name, ok, output });
  const report = {
    source: SOURCE, from: "1.0.0", to: "1.1.0",
    notes: changelogRange(CHANGELOG, "1.0.0", "1.1.0"),
    before: [check("test", true)],
    after: [check("lint", true), check("test", false, "boom")],
    pages: { errors: [], layout: [] },
    agent: null,
    superseded: [7],
    app: { from: "2.0.0", to: "2.0.1" },
  };
  it("shows checks, failures, superseded PRs and ported changelog links", () => {
    const body = prBody(report);
    assert.match(body, /\| lint \| – \| ✅ \|/);
    assert.match(body, /\| test \| ✅ \| ❌ \|/);
    assert.match(body, /boom/);
    assert.match(body, /Replaces #7/);
    assert.match(body, /App version \*\*2\.0\.0 → 2\.0\.1\*\*/);
    assert.match(prBody({ ...report, app: { from: "2.0.0", to: "2.0.0" } }), /stays at \*\*2\.0\.0/);
    assert.match(body, /`filcuk\/sma1-framework#90`/);
    assert.match(body, /blob\/v1\.1\.0\/app\/components\/file\.js/);
  });
  it("includes the agent report and flags an unfinished agent", () => {
    const agent = {
      reason: "minor upgrade", ok: true,
      summary: ["Changed `app/main.js`"], workarounds: ["Own copy"], followUps: ["Look\nhere"],
    };
    const body = prBody({ ...report, agent });
    assert.match(body, /- Changed `app\/main\.js`/);
    assert.match(body, /Not changed\.\n\n- Own copy/);
    assert.match(body, /- Look here/);
    assert.match(prBody({ ...report, agent: { ...agent, ok: false } }), /did not finish/);
  });
  it("reports the page comparison, including when it did not run", () => {
    assert.match(prBody(report), /No new errors or large layout changes/);
    assert.match(prBody({ ...report, pages: null }), /Not compared/);
    const body = prBody({ ...report, pages: { errors: ["bad"], layout: ["moved"] } });
    assert.match(body, /New errors:\n\n- bad/);
    assert.match(body, /in a browser:\n\n- moved/);
  });
  it("stays under GitHub's size limit", () => {
    const big = "- entry\n".repeat(20_000);
    const body = prBody({ ...report, notes: big, after: [check("test", false, big)] });
    assert.ok(body.length < 65_536);
    assert.match(body, /Truncated/);
  });
  it("redacts local paths with either slash", () => {
    const rules = [["C:\\Users\\me\\tmp\\x", "."], ["C:\\Users\\me", "~"]];
    assert.equal(redactPaths("c:/Users/me/tmp/x/a.js C:\\\\Users\\\\me\\b", rules), "./a.js ~\\b");
  });
  it("neutralises mentions outside code only", () => {
    assert.equal(neutralizeMentions("@bob `@media`"), "@\u200bbob `@media`");
  });
});

describe("app releases", () => {
  const tags = ["v1.0.0", "v1.2.0"].map((tag) => `abc\trefs/tags/${tag}`).join("\n");
  const ok = { name: "check", status: "completed", conclusion: "success" };
  it("bumps a released app version and keeps an unreleased one", () => {
    const next = (current, bump = "patch") => nextAppVersion({ current, tags, bump });
    assert.equal(next("1.2.0"), "1.2.1");
    assert.equal(next("1.2.0", "minor"), "1.3.0");
    assert.equal(next("1.2.0", "none"), "1.2.0");
    assert.equal(next("1.3.0"), "1.3.0");
    assert.equal(next(null), null);
  });
  it("reads and sets APP_VERSION only", () => {
    const file = 'export const FRAMEWORK_VERSION = "9.9.9";\nexport const APP_VERSION = "1.2.0";\n';
    assert.equal(readAppVersion(file), "1.2.0");
    assert.equal(readAppVersion(setAppVersion(file, "1.2.1")), "1.2.1");
    assert.match(setAppVersion(file, "1.2.1"), /FRAMEWORK_VERSION = "9\.9\.9"/);
    assert.equal(readAppVersion('export const APP_VERSION = "dev";'), null);
  });
  it("picks the latest merged upgrade PR", () => {
    const pr = (number, headRefName, mergedAt) => ({ number, headRefName, mergedAt });
    const prs = [
      pr(1, "framework-migrate-v1.0.0", "2026-12-01T00:00:00Z"),
      pr(2, "framework-migrate-v1.1.0", "2027-01-01T00:00:00Z"),
      pr(3, "feature", "2027-01-02T00:00:00Z"),
      pr(4, "framework-migrate-v1.2.0", null),
    ];
    assert.equal(latestMergedUpgrade(prs)?.number, 2);
    assert.equal(latestMergedUpgrade([prs[2], prs[3]]), null);
  });
  it("releases only a new version whose checks passed", () => {
    const reason = (state) => releaseSkipReason({ version: "1.2.1", tags, checks: [ok], ...state });
    assert.equal(reason({}), null);
    assert.match(reason({ version: null }), /APP_VERSION/);
    assert.match(reason({ version: "1.2.0" }), /already tagged/);
    assert.match(reason({ version: "1.1.0" }), /older/);
    assert.match(reason({ tags: "" }), /by hand/);
    assert.match(reason({ checks: [] }), /no checks/);
    assert.match(reason({ checks: [ok, { name: "deploy", status: "in_progress", conclusion: null }] }), /running: deploy/);
    assert.match(reason({ checks: [{ ...ok, conclusion: "failure" }] }), /failed: check/);
  });
  it("follows the fork's release title style", () => {
    assert.equal(releaseTitle({ name: "Stepper v1.2.0", tagName: "v1.2.0" }, "1.2.1"), "Stepper v1.2.1");
    assert.equal(releaseTitle({ name: "Big one", tagName: "v1.2.0" }, "1.2.1"), "v1.2.1");
    assert.equal(releaseTitle(null, "1.2.1"), "v1.2.1");
  });
});

describe("small helpers", () => {
  it("restores APP_VERSION", () => {
    const file = (v) => `export const FRAMEWORK_VERSION = "1.1.0";\nexport const APP_VERSION = "${v}";`;
    assert.equal(restoreAppVersion(file("1.2.0"), file("2.0.0")), file("1.2.0"));
  });
  it("fills templates literally and rejects unknown keys", () => {
    assert.equal(fillTemplate("a {{x}}", { x: "$& {{y}}" }), "a $& {{y}}");
    assert.throws(() => fillTemplate("{{nope}}", {}), /nope/);
  });
});
