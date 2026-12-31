import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { headingLabel } from "../app/shell/page-nav.js";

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
