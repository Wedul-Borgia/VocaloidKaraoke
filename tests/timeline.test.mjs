import { serialize, parseTimed } from "../src/domain/lyrics/lyrics.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { empty, validate, sample } from "../src/domain/model.ts";
import {
  ktvSegments,
  tracks,
  editPoint,
  shiftRange,
  issues,
  applyLyricLead,
} from "../src/domain/lyrics/timeline.ts";
import { blocks } from "../src/domain/reading/ruby.ts";
test("校准写入歌词，保留相对打点和独立笔记，支持反向偏移", () => {
  const note = { ...empty(500), note: "重听" };
  const result = applyLyricLead([note, line], 800, 5000);
  assert.deepEqual(result.lines, [{ ...line, a: 200, b: 3200 }, note]);
  assert.deepEqual(applyLyricLead(result.lines, -800, 5000).lines, [
    note,
    line,
  ]);
  const first = { ...line, a: 0, ruby: undefined };
  const trimmed = applyLyricLead([first], 800, 5000);
  assert.equal(trimmed.clipped, true);
  assert.deepEqual(trimmed.lines[0].cues, [
    [0, 0],
    [1, 0],
    [2, 1200],
    [3, 2200],
  ]);
  assert.throws(() => applyLyricLead([first], 4000, 5000));
  assert.throws(() => applyLyricLead([line], 1200, 5000));
});
const line = {
  ...empty(1000),
  b: 4000,
  jp: "二人で",
  cues: [
    [0, 0],
    [1, 800],
    [2, 2000],
    [3, 3000],
  ],
  ruby: [
    {
      start: 0,
      end: 2,
      source: "manual",
      reading: "ふたり",
      beats: [400, 1000],
    },
  ],
  note: "保持",
};
test("KTV 分行保留原句、分拍和绝对打点，跳过共用读音内部的断点", () => {
  const source = { ...line, ktvBreaks: [1, 2] };
  const parts = blocks(source, []);
  const [a, b] = ktvSegments(source, parts, 5000);
  assert.equal(a.jp, "二人");
  assert.deepEqual(a.ruby[0].beats, [400, 1000]);
  assert.equal(a.b, 3000);
  assert.equal(b.a, 3000);
  assert.deepEqual(b.cues, [
    [0, 0],
    [1, 1000],
  ]);
  assert.equal(source.jp, "二人で");
});
test("LRC 导出后保留句尾至下一句之间的间奏", () => {
  const [a, b] = parseTimed(
    serialize([line, { ...empty(5200), jp: "夜", b: 6400 }]),
  );
  assert.equal(a.b, 4000);
  assert.equal(b.a, 5200);
  assert.equal(b.b, 6400);
  assert.deepEqual(a.cues, line.cues);
});
const build = (l) => tracks(l, blocks(l, []), 10000);
test("原文边界变化按比例保留词内拍点，假名单独调整不改变原文", () => {
  const t = build(line);
  const changed = editPoint(t, { lane: "char", i: 2 }, 2000, 10000);
  assert.deepEqual(changed.ruby[0].beats, [200, 500]);
  const beat = editPoint(
    build(changed),
    { lane: "kana", block: 0, i: 2 },
    1600,
    10000,
  );
  assert.deepEqual(beat.ruby[0].beats, [200, 600]);
  assert.deepEqual(beat.cues, changed.cues);
  assert.equal(beat.note, line.note);
  assert.throws(() => editPoint(t, { lane: "char", i: 1 }, 3100, 10000));
  assert.throws(() =>
    editPoint(t, { lane: "kana", block: 0, i: 1 }, 2000, 10000),
  );
  const data = { version: 1, songs: [sample()] };
  data.songs[0].versions[0].lines = [beat];
  validate(data);
});
test("句尾调整保持句内打点和注音节奏", () => {
  const longer = editPoint(build(line), { lane: "line", i: 1 }, 7000, 10000);
  assert.deepEqual(
    longer.cues.map((c) => c[1]),
    [0, 800, 2000, 6000],
  );
  assert.deepEqual(longer.ruby[0].beats, [400, 1000]);
  const later = editPoint(build(line), { lane: "line", i: 0 }, 1200, 10000);
  assert.deepEqual(
    later.cues.map((c) => c[1]),
    [0, 600, 1800, 2800],
  );
  assert.deepEqual(later.ruby[0].beats, [200, 800]);
  assert.throws(() =>
    editPoint(build(line), { lane: "line", i: 0 }, 1500, 10000),
  );
  const late = editPoint(
    build(line),
    { lane: "char", i: 1 },
    3500,
    10000,
    true,
  );
  assert.deepEqual(
    late.cues.map((c) => c[1]),
    [0, 2500, 2750, 3000],
  );
  assert.throws(() =>
    editPoint(build(line), { lane: "line", i: 0 }, 4100, 10000),
  );
  assert.throws(() =>
    editPoint(build(line), { lane: "line", i: 1 }, 12000, 10000),
  );
});
test("移动选区保留独立时间点，非法偏移整批拒绝", () => {
  const marker = empty(1500);
  const next = { ...empty(5000), jp: "次", b: 6000 };
  const lines = [line, marker, next];
  const ids = new Set([line.id]);
  const shifted = shiftRange(lines, ids, 500, 10000);
  assert.deepEqual(
    shifted.map((l) => l.a),
    [1500, 1500, 5000],
  );
  assert.equal(shifted[0].cues, line.cues);
  assert.throws(() => shiftRange(lines, ids, -1100, 10000));
  assert.throws(() => shiftRange(lines, ids, 1500, 10000));
  assert.throws(() =>
    shiftRange(lines, new Set([line.id, next.id]), 4500, 10000),
  );
  assert.equal(line.a, 1000);
});
test("检查时间重叠、未标注汉字与越界分拍", () => {
  const l = {
    ...line,
    jp: "二人空",
    ruby: [{ ...line.ruby[0], beats: [400, 2200] }],
  };
  assert.deepEqual(
    issues(l, blocks(l, []), { ...empty(3000), jp: "次" }, 10000),
    ["重叠", "缺注音", "分拍越界"],
  );
  const emoji = { ...empty(0), jp: "🎵空", b: 2000 };
  assert.deepEqual(build(emoji).offsets, [0, 2, 3]);
});
