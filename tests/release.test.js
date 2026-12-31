import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  bumpVersion,
  compareSemver,
  extractReleaseNotes,
  parseSemver,
  releaseChangelog,
  releaseConsistencyProblems,
  setFrameworkVersion,
  setLockVersion,
  suggestBump,
  unreleasedBody,
} from "../scripts/lib/release.mjs";

const BASE = "https://github.com/filcuk/sma1-framework";
const CHANGELOG = `# Changelog

Intro.

## [Unreleased]

### Added

- New thing.

### Fixed

- A bug.

## [1.0.0] - 2026-12-31

### Fixed

- Older fix.

[Unreleased]: ${BASE}/compare/v1.0.0...HEAD
[1.0.0]: ${BASE}/compare/v0.15.1...v1.0.0
`;

describe("semver helpers", () => {
  it("parses only plain X.Y.Z", () => {
    assert.deepEqual(parseSemver("1.2.3"), [1, 2, 3]);
    assert.equal(parseSemver("1.2"), null);
    assert.equal(parseSemver("v1.2.3"), null);
    assert.equal(parseSemver("01.2.3"), null);
  });

  it("compares numerically", () => {
    assert.ok(compareSemver("1.10.0", "1.9.9") > 0);
    assert.ok(compareSemver("0.15.1", "1.0.0") < 0);
    assert.equal(compareSemver("1.0.0", "1.0.0"), 0);
  });

  it("bumps major / minor / patch", () => {
    assert.equal(bumpVersion("1.2.3", "major"), "2.0.0");
    assert.equal(bumpVersion("1.2.3", "minor"), "1.3.0");
    assert.equal(bumpVersion("1.2.3", "patch"), "1.2.4");
  });

  it("suggests a bump from [Unreleased] entries", () => {
    assert.equal(suggestBump("### Changed\n\n- **Breaking (x):** y"), "major");
    assert.equal(suggestBump("### Added\n\n- z"), "minor");
    assert.equal(suggestBump("### Fixed\n\n- z"), "patch");
  });
});

describe("releaseChangelog", () => {
  it("moves [Unreleased] into a dated section and updates links", () => {
    const next = releaseChangelog(CHANGELOG, {
      version: "1.1.0",
      previous: "1.0.0",
      date: "2027-01-05",
    });
    assert.match(
      next,
      /## \[Unreleased\]\n\n## \[1\.1\.0\] - 2027-01-05\n\n### Added\n\n- New thing\.\n\n### Fixed\n\n- A bug\.\n\n## \[1\.0\.0\]/
    );
    assert.match(
      next,
      new RegExp(
        `\\[Unreleased\\]: ${BASE}/compare/v1\\.1\\.0\\.\\.\\.HEAD\\n` +
          `\\[1\\.1\\.0\\]: ${BASE}/compare/v1\\.0\\.0\\.\\.\\.v1\\.1\\.0\\n` +
          `\\[1\\.0\\.0\\]:`
      )
    );
    assert.equal(unreleasedBody(next), "");
  });

  it("preserves CRLF line endings", () => {
    const next = releaseChangelog(CHANGELOG.replace(/\n/g, "\r\n"), {
      version: "1.0.1",
      previous: "1.0.0",
      date: "2027-01-05",
    });
    assert.ok(next.includes("## [1.0.1] - 2027-01-05\r\n"));
    assert.ok(!/[^\r]\n/.test(next));
  });

  it("refuses an empty [Unreleased]", () => {
    const empty = CHANGELOG.replace(/## \[Unreleased\][\s\S]*?(?=## \[1\.0\.0\])/, "## [Unreleased]\n\n");
    assert.throws(
      () => releaseChangelog(empty, { version: "1.0.1", previous: "1.0.0", date: "2027-01-05" }),
      /no entries/
    );
  });

  it("refuses when the [Unreleased] link disagrees with the current version", () => {
    assert.throws(
      () => releaseChangelog(CHANGELOG, { version: "1.0.1", previous: "0.9.0", date: "2027-01-05" }),
      /compares from v1\.0\.0/
    );
  });

  it("refuses a duplicate section and a bad date", () => {
    assert.throws(
      () => releaseChangelog(CHANGELOG, { version: "1.0.0", previous: "1.0.0", date: "2027-01-05" }),
      /already has a 1\.0\.0 section/
    );
    assert.throws(
      () => releaseChangelog(CHANGELOG, { version: "1.0.1", previous: "1.0.0", date: "5/1/2027" }),
      /YYYY-MM-DD/
    );
  });
});

describe("extractReleaseNotes", () => {
  it("returns a section body without the footer links", () => {
    assert.equal(extractReleaseNotes(CHANGELOG, "1.0.0"), "### Fixed\n\n- Older fix.");
    assert.equal(extractReleaseNotes(CHANGELOG, "9.9.9"), null);
  });
});

describe("version file edits", () => {
  it("sets FRAMEWORK_VERSION and keeps APP_VERSION", () => {
    const src = 'export const FRAMEWORK_VERSION = "1.0.0";\nexport const APP_VERSION = "0.0.0";\n';
    assert.equal(
      setFrameworkVersion(src, "1.1.0"),
      'export const FRAMEWORK_VERSION = "1.1.0";\nexport const APP_VERSION = "0.0.0";\n'
    );
  });

  it("sets frameworkVersion in the lock", () => {
    const lock = '{\n  "schemaVersion": 2,\n  "frameworkVersion": "1.0.0",\n  "components": ["*"]\n}\n';
    assert.match(setLockVersion(lock, "1.1.0"), /"frameworkVersion": "1\.1\.0"/);
  });
});

describe('releaseConsistencyProblems', () => {
  const versionSource = 'export const FRAMEWORK_VERSION = "1.0.0";\n';
  const lockSource = '{ "frameworkVersion": "1.0.0" }';

  it('is empty when version.js, the lock and the changelog agree', () => {
    assert.deepEqual(
      releaseConsistencyProblems('1.0.0', { versionSource, lockSource, changelog: CHANGELOG }),
      []
    );
  });

  it('reports each mismatch for a tag that does not match the tree', () => {
    const problems = releaseConsistencyProblems('1.1.0', {
      versionSource,
      lockSource,
      changelog: CHANGELOG,
    });
    assert.equal(problems.length, 3);
    assert.match(problems[0], /FRAMEWORK_VERSION is 1\.0\.0/);
    assert.match(problems[1], /frameworkVersion is 1\.0\.0/);
    assert.match(problems[2], /no ## \[1\.1\.0\] section/);
  });

  it('rejects a non-SemVer tag', () => {
    assert.match(
      releaseConsistencyProblems('1.0', { versionSource, lockSource, changelog: CHANGELOG })[0],
      /not SemVer/
    );
  });
});
