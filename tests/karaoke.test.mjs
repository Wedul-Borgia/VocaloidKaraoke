import assert from "node:assert/strict";
import test from "node:test";
import { parseTimed, serialize, shift } from "../src/domain/lyrics/lyrics.ts";
import { timings } from "../src/domain/lyrics/karaoke.ts";
import { empty } from "../src/domain/model.ts";
test("普通歌词按读音长度分配时间", () => {
  const line = { ...empty(1000), jp: "空が", b: 4000 };
  assert.deepEqual(
    timings([{ base: "空", reading: "そら" }, { base: "が" }], line, 0),
    [0, 2000, 3000],
  );
});
test("增强 LRC 的逐词时间优先，整体偏移和导出可还原", () => {
  const lines = parseTimed(
    "[00:10.00]<00:10.50>空<00:12.25>が<00:13.00>\n[00:15]続き",
  );
  const [l] = lines;
  assert.equal(l.jp, "空が");
  assert.deepEqual(timings([{ base: l.jp }], l, 0), [500, 2250, 3000]);
  const copy = parseTimed(serialize(shift(lines, "-2")))[0];
  assert.equal(copy.a, 8000);
  assert.deepEqual(copy.cues, l.cues);
});
