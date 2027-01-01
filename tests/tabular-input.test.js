import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdFactory,
  normalizeColumns,
  normalizeRows,
  reorderDropIndex,
  spanIndexAt,
  parseColumnType,
  coerceCellValue,
  defaultValueForType,
  parseClipboardTable,
  formatClipboardTable,
  formatCellForClipboard,
  isTabularClipboardText,
  splitClipboardMatrix,
  detectColumnType,
  detectAutoColumnType,
  toggledLogicalText,
  isNumericCellValue,
  isLogicalCellValue,
  isNumberDraft,
} from "../app/components/tabular-input.js";

test("parseColumnType accepts known types and defaults unknown to text", () => {
  assert.equal(parseColumnType("text"), "text");
  assert.equal(parseColumnType("NUMBER"), "number");
  assert.equal(parseColumnType("logical"), "logical");
  assert.equal(parseColumnType("auto"), "auto");
  assert.equal(parseColumnType("date"), "text");
  assert.equal(parseColumnType(""), "text");
  assert.equal(parseColumnType(undefined), "text");
});

test("generated ids skip ids supplied by the caller", () => {
  const nextId = createIdFactory();
  const columns = normalizeColumns(
    [{ label: "A" }, { id: "col-1" }, { id: " col-2 " }, { id: "col-4" }],
    nextId
  );
  const rows = normalizeRows([{ id: "row-5" }, {}], columns, nextId);
  const ids = [...columns, ...rows].map(({ id }) => id);
  ids.push(nextId("col"), nextId("row"));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(
    columns.slice(1).map(({ id }) => id),
    ["col-1", "col-2", "col-4"]
  );
  assert.equal(rows[0].id, "row-5");
});

test("repeated column and row ids are replaced, keeping the first", () => {
  const nextId = createIdFactory();
  const columns = normalizeColumns(
    [
      { id: "col-2", label: "B", type: "text" },
      { id: "col-2", label: "G", type: "text" },
    ],
    nextId
  );
  assert.equal(columns[0].id, "col-2");
  assert.notEqual(columns[1].id, "col-2");
  const rows = normalizeRows(
    [
      { id: "r", cells: { "col-2": "42" } },
      { id: "r", cells: {} },
    ],
    columns,
    nextId
  );
  assert.equal(rows[0].cells["col-2"], "42");
  assert.equal(rows[0].cells[columns[1].id], "");
  assert.notEqual(rows[1].id, "r");
});

test("reorderDropIndex counts the other items before the pointer", () => {
  // Uneven widths: midpoints 50, 200, 320
  const spans = [
    { start: 0, end: 100 },
    { start: 100, end: 300 },
    { start: 300, end: 340 },
  ];
  assert.equal(reorderDropIndex(spans, 0, 60), 0);
  assert.equal(reorderDropIndex(spans, 0, 210), 1);
  assert.equal(reorderDropIndex(spans, 0, 999), 2);
  assert.equal(reorderDropIndex(spans, 2, 210), 2);
  assert.equal(reorderDropIndex(spans, 2, 190), 1);
  assert.equal(reorderDropIndex(spans, 2, -50), 0);
  assert.equal(reorderDropIndex(spans, 1, 150), 1);
});

test("spanIndexAt finds the span under a position and clamps outside", () => {
  const spans = [
    { start: 10, end: 50 },
    { start: 50, end: 90 },
    { start: 90, end: 200 },
  ];
  assert.equal(spanIndexAt(spans, -5), 0);
  assert.equal(spanIndexAt(spans, 49), 0);
  assert.equal(spanIndexAt(spans, 50), 1);
  assert.equal(spanIndexAt(spans, 999), 2);
});

test("formatClipboardTable can leave out the header row", () => {
  const columns = [
    { id: "a", label: "A", type: "text" },
    { id: "b", label: "B", type: "logical" },
  ];
  const rows = [{ id: "r1", cells: { a: "x\ty", b: true } }];
  assert.equal(
    formatClipboardTable(columns, rows, { includeHeader: false }),
    '"x\ty"\ttrue'
  );
});

test("defaultValueForType matches each column type", () => {
  assert.equal(defaultValueForType("text"), "");
  assert.equal(defaultValueForType("number"), null);
  assert.equal(defaultValueForType("logical"), false);
});

test("coerceCellValue to text", () => {
  assert.equal(coerceCellValue(null, "text"), "");
  assert.equal(coerceCellValue(true, "text"), "true");
  assert.equal(coerceCellValue(12, "text"), "12");
  assert.equal(coerceCellValue("hello", "text"), "hello");
});

test("coerceCellValue to number", () => {
  assert.equal(coerceCellValue("", "number"), null);
  assert.equal(coerceCellValue(null, "number"), null);
  assert.equal(coerceCellValue("12.5", "number"), 12.5);
  assert.equal(coerceCellValue("1,000", "number"), 1000);
  assert.equal(coerceCellValue(true, "number"), 1);
  assert.equal(coerceCellValue("nope", "number"), null);
});

test("coerceCellValue to logical", () => {
  assert.equal(coerceCellValue(true, "logical"), true);
  assert.equal(coerceCellValue(0, "logical"), false);
  assert.equal(coerceCellValue("yes", "logical"), true);
  assert.equal(coerceCellValue("off", "logical"), false);
  assert.equal(coerceCellValue("", "logical"), false);
  assert.equal(coerceCellValue("maybe", "logical"), true);
});

test("isNumberDraft accepts in-progress numeric input", () => {
  assert.equal(isNumberDraft(""), true);
  assert.equal(isNumberDraft("-"), true);
  assert.equal(isNumberDraft("12"), true);
  assert.equal(isNumberDraft("1,000"), true);
  assert.equal(isNumberDraft("1."), true);
  assert.equal(isNumberDraft(".5"), true);
  assert.equal(isNumberDraft("1e-"), true);
  assert.equal(isNumberDraft("1e-3"), true);
});

test("isNumberDraft rejects non-numeric input", () => {
  assert.equal(isNumberDraft("abc"), false);
  assert.equal(isNumberDraft("1a"), false);
  assert.equal(isNumberDraft("--1"), false);
  assert.equal(isNumberDraft("1.2.3"), false);
  assert.equal(isNumberDraft("1 2"), false);
});

test("parseClipboardTable splits TSV and pads short rows", () => {
  assert.deepEqual(parseClipboardTable("a\tb\nc"), [
    ["a", "b"],
    ["c", ""],
  ]);
  assert.deepEqual(parseClipboardTable("a\tb\r\nc\td\n"), [
    ["a", "b"],
    ["c", "d"],
  ]);
});

test("isTabularClipboardText detects tabs and multi-line", () => {
  assert.equal(isTabularClipboardText("a\tb"), true);
  assert.equal(isTabularClipboardText("a\nb"), true);
  assert.equal(isTabularClipboardText("single"), false);
  assert.equal(isTabularClipboardText(""), false);
});

test("parseClipboardTable keeps a quoted multi-line Excel cell as one cell", () => {
  assert.deepEqual(parseClipboardTable('"line1\nline2"'), [["line1\nline2"]]);
  assert.deepEqual(parseClipboardTable('"line1\r\nline2"\r\n'), [
    ["line1\nline2"],
  ]);
  assert.equal(isTabularClipboardText('"line1\nline2"\r\n'), false);
});

test("parseClipboardTable keeps tabs inside quotes and unescapes doubled quotes", () => {
  assert.deepEqual(parseClipboardTable('"a\tb"\tc'), [["a\tb", "c"]]);
  assert.deepEqual(parseClipboardTable('"say ""hi"""\tx'), [['say "hi"', "x"]]);
  assert.deepEqual(parseClipboardTable('5" pipe\tx'), [['5" pipe', "x"]]);
});

test("parseClipboardTable handles mixed quoted and plain cells", () => {
  assert.deepEqual(
    parseClipboardTable('id\tnote\r\n1\t"two\r\nlines"\r\n2\tplain\r\n'),
    [
      ["id", "note"],
      ["1", "two\nlines"],
      ["2", "plain"],
    ]
  );
  assert.deepEqual(parseClipboardTable("a\n\n"), [["a"], [""]]);
  assert.deepEqual(parseClipboardTable("\n"), [[""]]);
});

test("formatClipboardTable output parses back to the same values", () => {
  const columns = [
    { id: "a", label: "Name", type: "text" },
    { id: "b", label: 'Note "x"', type: "text" },
  ];
  const rows = [
    { id: "r1", cells: { a: "one\ttab", b: "two\nlines" } },
    { id: "r2", cells: { a: 'quote "q"', b: "" } },
  ];
  assert.deepEqual(parseClipboardTable(formatClipboardTable(columns, rows)), [
    ["Name", 'Note "x"'],
    ["one\ttab", "two\nlines"],
    ['quote "q"', ""],
  ]);
});

test("detectColumnType prefers number, then logical, else text", () => {
  assert.equal(detectColumnType(["1", "2.5", ""]), "number");
  assert.equal(detectColumnType(["1,000", "2"]), "number");
  assert.equal(detectColumnType(["yes", "no", ""]), "logical");
  assert.equal(detectColumnType(["true", "false"]), "logical");
  assert.equal(detectColumnType(["1", "2", "x"]), "text");
  assert.equal(detectColumnType(["", "", ""]), "text");
  assert.equal(detectColumnType([]), "text");
});

test("detectAutoColumnType only picks numbers that convert without loss", () => {
  for (const values of [["1", "", "2.5"], ["1,000", "-3"], ["0", "0.5", ".5"], [1e21, 2]]) {
    assert.equal(detectAutoColumnType(values), "number", String(values));
  }
  for (const text of ["007", "+420123", "1,2", "0x10", "12345678901234567890", "-", "12a"]) {
    assert.equal(detectAutoColumnType(["1", text]), "text", text);
  }
});

test("detectAutoColumnType needs every row filled for logical", () => {
  assert.equal(detectAutoColumnType(["yes", "No", "TRUE", false]), "logical");
  assert.equal(detectAutoColumnType(["yes", ""]), "text");
  assert.equal(detectAutoColumnType(["y", "n"]), "text");
  assert.equal(detectAutoColumnType(["", null]), "text");
  assert.equal(detectAutoColumnType([]), "text");
});

test("auto values are kept as text and toggles keep the entered style", () => {
  assert.equal(coerceCellValue("007", "auto"), "007");
  assert.equal(coerceCellValue(true, "auto"), "true");
  assert.equal(defaultValueForType("auto"), "");
  assert.equal(toggledLogicalText("yes", false), "no");
  assert.equal(toggledLogicalText("No", true), "Yes");
  assert.equal(toggledLogicalText("TRUE", false), "FALSE");
  assert.equal(toggledLogicalText("", true), "true");
});

test("isNumericCellValue and isLogicalCellValue helpers", () => {
  assert.equal(isNumericCellValue("12"), true);
  assert.equal(isNumericCellValue("x"), false);
  assert.equal(isLogicalCellValue("yes"), true);
  assert.equal(isLogicalCellValue("maybe"), false);
});

test("formatClipboardTable emits Excel TSV with header row", () => {
  const text = formatClipboardTable(
    [
      { id: "name", label: "Name", type: "text" },
      { id: "qty", label: "Qty", type: "number" },
      { id: "on", label: "On", type: "logical" },
    ],
    [
      { id: "r1", cells: { name: "Widget", qty: 12, on: true } },
      { id: "r2", cells: { name: "Gadget", qty: null, on: false } },
    ]
  );
  assert.equal(text, "Name\tQty\tOn\nWidget\t12\ttrue\nGadget\t\tfalse");
});

test("formatClipboardTable quotes cells with tabs or newlines", () => {
  assert.equal(
    formatClipboardTable(
      [{ id: "a", label: "A", type: "text" }],
      [{ id: "r1", cells: { a: "x\ty" } }]
    ),
    'A\n"x\ty"'
  );
});

test("formatCellForClipboard handles null and logical", () => {
  assert.equal(formatCellForClipboard(null, "number"), "");
  assert.equal(formatCellForClipboard(true, "logical"), "true");
  assert.equal(formatCellForClipboard(false, "logical"), "false");
});

test("splitClipboardMatrix treats all rows as data by default", () => {
  assert.deepEqual(splitClipboardMatrix([
    ["a", "b"],
    ["1", "2"],
  ]), {
    labels: ["Column 1", "Column 2"],
    data: [
      ["a", "b"],
      ["1", "2"],
    ],
  });
});

test("splitClipboardMatrix uses first row as headers when requested", () => {
  assert.deepEqual(
    splitClipboardMatrix(
      [
        ["Name", "Qty"],
        ["Widget", "12"],
      ],
      { firstRowIsHeader: true }
    ),
    {
      labels: ["Name", "Qty"],
      data: [["Widget", "12"]],
    }
  );
});

test("splitClipboardMatrix falls back empty header cells to Column N", () => {
  assert.deepEqual(
    splitClipboardMatrix([["", "On"], ["x", "true"]], {
      firstRowIsHeader: true,
    }),
    {
      labels: ["Column 1", "On"],
      data: [["x", "true"]],
    }
  );
});

test("splitClipboardMatrix returns null for empty matrix", () => {
  assert.equal(splitClipboardMatrix([]), null);
  assert.equal(splitClipboardMatrix([[]]), null);
});
