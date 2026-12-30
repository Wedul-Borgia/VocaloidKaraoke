import test from "node:test";
import assert from "node:assert/strict";
import {
  sameRange,
  clipLines,
  pitchHistory,
  bytes,
  archiveDay,
} from "../src/domain/archive.ts";
const take = { range: { a: 500, b: 1500 }, version: "first" };
const track = (c, n = 50) => ({
  hz: new Float32Array(n).fill(440 * 2 ** (c / 1200)),
  confidence: new Float32Array(n).fill(0.98),
});
test("版本、范围和歌词校准决定归档位置，边界不带入下一句", () => {
  const v = {
    lyricLeadMs: 500,
    lines: [
      { a: 0, b: 1000, jp: "一" },
      { a: 1000, b: 2000, jp: "二" },
      { a: 2000, b: 3000, jp: "三" },
    ],
  };
  assert.deepEqual(clipLines(take, v), [v.lines[1]]);
  assert(!sameRange(take, { ...take, version: "other" }));
  assert(!sameRange(take, { ...take, range: { a: 501, b: 1500 } }));
  assert(sameRange(take, { ...take, shiftMs: 300 }));
  assert.equal(archiveDay(new Date(2026, 4, 1, 0, 5).getTime()), "2026-05-01");
  assert.equal(bytes(1048576), "1.0 MB");
});
test("各次只对照共同清晰帧，正负偏差不抵消", () => {
  const a = track(90),
    b = track(-20),
    guide = track(0);
  a.hz[0] = 0;
  b.confidence[1] = 0.7;
  guide.hz[2] = 0;
  b.hz[0] = 200;
  a.hz[1] = 110;
  assert.deepEqual(pitchHistory([a, b], guide), {
    overlap: 940,
    errors: [90, 20],
  });
});
test("人声不足或明显移调时不报趋势", () => {
  assert.ok(pitchHistory([track(10, 19), track(0)], track(0)).warning);
  assert.ok(pitchHistory([track(1200), track(0)], track(0)).warning);
  assert.ok(pitchHistory([track(0)], track(0)).warning);
});
