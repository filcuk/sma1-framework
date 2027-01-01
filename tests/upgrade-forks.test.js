import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agentReason,
  changelogRange,
  fillTemplate,
  filterForks,
  hasBreaking,
  jumpType,
  latestTag,
  neutralizeMentions,
  newFailures,
  parseUpgradeArgs,
  prBody,
  redactPaths,
  restoreAppVersion,
  selectForks,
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
      version: null, only: [], agent: "auto", dryRun: false,
    });
  });
  it("parses every option, in both value styles", () => {
    assert.deepEqual(
      parseUpgradeArgs(["--version", "v1.2.3", "--only=a, b", "--agent", "needed", "--dry-run"]),
      { version: "1.2.3", only: ["a", "b"], agent: "needed", dryRun: true }
    );
  });
  it("rejects mistakes instead of running for real", () => {
    for (const argv of [["--dryrun"], ["--dry-run=false"], ["--agent", "maybe"], ["--version", "1.2"],
      ["--only"], ["--only", "--dry-run"], ["--only", ","], ["a"]]) {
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
  };
  it("shows checks, failures, superseded PRs and ported changelog links", () => {
    const body = prBody(report);
    assert.match(body, /\| lint \| – \| ✅ \|/);
    assert.match(body, /\| test \| ✅ \| ❌ \|/);
    assert.match(body, /boom/);
    assert.match(body, /Replaces #7/);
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
