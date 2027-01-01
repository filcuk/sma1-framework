import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { comparePages } from "../scripts/lib/page-compare.mjs";

const element = (id, height, parents = [], inert = false) => ({ id, height, parents, inert });
const page = (elements, errors = []) => ({ "index.html": { elements, errors } });

describe("comparePages", () => {
  it("reports nothing for identical pages and small drift", () => {
    const before = page([element("a", 100), element("b", 1000)], ["old error"]);
    const after = page([element("a", 139), element("b", 1200)], ["old error"]);
    assert.deepEqual(comparePages(before, after), { errors: [], layout: [] });
  });

  it("reports only new errors", () => {
    const { errors } = comparePages(page([], ["old"]), page([], ["old", "new"]));
    assert.deepEqual(errors, ["`index.html`: new"]);
  });

  it("names the outermost part that appeared, not its contents or parents", () => {
    const before = page([
      element("section", 42),
      element("panel", 0, ["section"]),
      element("editor", 0, ["panel", "section"]),
    ]);
    const after = page([
      element("section", 405),
      element("panel", 363, ["section"], true),
      element("editor", 192, ["panel", "section"], true),
    ]);
    assert.deepEqual(comparePages(before, after).layout, [
      "`index.html` `#panel`: now visible on load (363px), but cannot be clicked",
    ]);
  });

  it("reports parts that disappeared or were removed", () => {
    const before = page([element("a", 50), element("b", 50), element("hidden", 0)]);
    assert.deepEqual(comparePages(before, page([element("a", 0)])).layout, [
      "`index.html` `#a`: no longer visible on load",
      "`index.html` `#b`: no longer on the page",
    ]);
  });

  it("reports a height change at its source", () => {
    const before = page([element("outer", 200), element("inner", 100, ["outer"])]);
    const after = page([element("outer", 400), element("inner", 300, ["outer"])]);
    assert.deepEqual(comparePages(before, after).layout, [
      "`index.html` `#inner`: height 100px → 300px",
    ]);
  });
});
