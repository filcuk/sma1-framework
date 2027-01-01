import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { collectHeadings, headingLabel } from "../app/shell/page-nav.js";

describe("collectHeadings", () => {
  const heading = (id, ...attrs) => ({
    id,
    hasAttribute: (name) => attrs.includes(name),
  });

  it("skips headings without an id or with data-no-page-nav, keeping order", () => {
    const intro = heading("intro");
    const tier = heading("tier", "data-page-nav-tier");
    const last = heading("last");
    const root = {
      querySelectorAll: () => [
        intro,
        heading(""),
        heading("hidden", "data-no-page-nav"),
        tier,
        heading("hidden-tier", "data-page-nav-tier", "data-no-page-nav"),
        last,
      ],
    };
    assert.deepEqual(collectHeadings(root, "h2"), [intro, tier, last]);
  });
});

describe("headingLabel", () => {
  it("uses the heading text, whitespace-normalised", () => {
    assert.equal(
      headingLabel({ dataset: {}, textContent: "  M: Tabular\n  → M-JSON " }),
      "M: Tabular → M-JSON"
    );
  });

  it("prefers a non-empty data-page-nav-label", () => {
    assert.equal(
      headingLabel({
        dataset: { pageNavLabel: " Conversion " },
        textContent: "M: Tabular → M-JSON",
      }),
      "Conversion"
    );
  });

  it("falls back to text when the label override is blank", () => {
    assert.equal(
      headingLabel({ dataset: { pageNavLabel: "   " }, textContent: "Output" }),
      "Output"
    );
  });
});
