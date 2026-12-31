import { test } from "node:test";
import assert from "node:assert/strict";
import { bounds } from "../src/domain/practice.ts";
const lyrics = [
  { a: 200, b: 0, jp: "あ" },
  { a: 300, b: 450, jp: "" },
  { a: 800, b: 0, jp: "い" },
];
test("loop uses next lyric, skips bookmarks and accounts for lead", () => {
  assert.deepEqual(bounds(lyrics, lyrics[0], 300, 1200), { a: 0, b: 500 });
  assert.deepEqual(bounds(lyrics, lyrics[2], -50, 1200), { a: 850, b: 1200 });
  assert.equal(bounds(lyrics, lyrics[2], 0, 0), undefined);
});
test("loop prefers explicit end and never plays outside video", () => {
  assert.deepEqual(bounds(lyrics, lyrics[1], -100, 510), { a: 400, b: 510 });
  assert.equal(bounds(lyrics, lyrics[1], 500, 1200), undefined);
  assert.equal(bounds(lyrics, lyrics[2], 0, 700), undefined);
});
import { lyricAtTime } from "../src/domain/practice.ts";
test("歌词时间索引与原有选择规则一致，含重叠、空档、同起点及未排序歌词", () => {
  const rows = [
    { a: 0, b: 200 },
    { a: 50, b: 120 },
    { a: 50, b: 100 },
    { a: 220, b: 0 },
    { a: 300, b: 321 },
  ];
  for (const lines of [rows, rows.slice().reverse(), []]) {
    const lookup = lyricAtTime(lines);
    for (let t = -1; t <= 340; t++)
      assert.equal(
        lookup(t),
        lines.findLast((l) => l.a <= t && (!l.b || l.b > t)),
      );
  }
});
