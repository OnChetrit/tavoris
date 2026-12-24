const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parse, fromAI, problem, duration } = require("../notes.js");
const today = "2026-12-24";
const read = text => parse(text, today)[0];

test("pasted Hebrew mixed-format notes keep totals separate from clocks", () => {
  const rows = parse("12/12 08:00–17:00 משרד\r\n13.12 עבדתי 8 וחצי שעות\n\n14/12 הגעתי בשמונה וחצי ויצאתי בארבע בערב", today);
  assert.deepEqual(rows.map(r => [r.date, r.start, r.end, r.total, r.location]), [
    ["2026-12-12", "08:00", "17:00", "", "משרד"],
    ["2026-12-13", "", "", "8:30", ""],
    ["2026-12-14", "08:30", "16:00", "", ""]
  ]);
  for (const row of rows) assert.equal(problem(row, today), "");
});

test("date conventions, context labels, notes punctuation and end first", () => {
  for (const [input, date] of [
    ["ב-2 בדצמבר עבדתי 8.5 שעות", "2026-12-02"], ["3/12/25 8.5", "2025-12-03"],
    ["2025-02-15 8.5", "2025-02-15"], ["8.5 שעות ב 3/12", "2026-12-03"],
    ["אתמול 8.5 שעות", "2026-12-23"], ["היום 8.5", today]
  ]) {
    assert.equal(read(input).date, date);
    assert.equal(read(input).total, "8.5");
  }
  for (const input of ["12/12 0900 1630", "12.12 סיום 16:30 התחלה 9",
    "12/12 מ־9 עד 16:30", "12/12 9:00-16:30 סה״כ 7.5 שעות"]) {
    const row = read(input);
    assert.deepEqual([row.start, row.end], ["09:00", "16:30"]);
  }
  assert.equal(parse("1/12 8 שעות, 2/12 9 שעות;3/12 8-16", today).length, 3);
});

test("total hours support decimals, fractions, minutes and shorthand", () => {
  for (const value of ["8.5", "8,5 שעות", "שמונה וחצי שעות", "8 שעות וחצי",
    "8 שעות ו-30 דקות", "8:30", "סה״כ 8.50 שעות", "8.5 שעות באתר 3"]) {
    const row = read("3/12 " + value);
    assert.equal(duration(row.total), 8.5, value);
    assert.equal(row.start + row.end, "");
  }
  assert.equal(read("3/12 8.5 שעות באתר 3").location, "אתר 3");
  assert.equal(duration("8:75"), 0);
  assert.equal(duration("1e3"), 0);
});

test("impossible dates, shifts, missing and contradictory data stay out", () => {
  for (const line of ["31/11 8-16", "29.02.2026 9-17", "25/12 8", "8 שעות",
    "1/12 22:00–02:00", "1/12 12:00-12:00", "1/12 8:72–17:00",
    "1/12 8-12 13-18", "1/12 8-17 הפסקה 30 דקות", "1/12 8-17 סהכ 4 שעות",
    "1/12 מ-8", "1/12 25 שעות", "1/12 0", "1/12 חופש", "1/12 10 דקות"]) {
    assert.ok(problem(read(line), today), line);
  }
});

test("AI drafts stay aligned with original text and cannot mix totals and clocks", () => {
  const sources = ["3/12 שמונה ורבע שעות"];
  const row = { line: 0, date: "2026-12-03", start: "", end: "", totalMinutes: 495, location: "", needsReview: false };
  const [draft] = fromAI(sources, [row]);
  assert.equal(draft.source, sources[0]);
  assert.equal(duration(draft.total), 8.25);
  for (const rows of [[], [{ ...row, line: 1 }], [{ ...row, start: "09:00" }],
    [{ ...row, totalMinutes: 2000 }], [{ ...row, location: {} }]]) {
    assert.throws(() => fromAI(sources, rows));
  }
});
