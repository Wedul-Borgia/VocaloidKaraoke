import test from "node:test";
import assert from "node:assert/strict";
import {
  candidate,
  rank,
  mergePreview,
  replaceLyrics,
  parseYrc,
  pairTranslation,
} from "../src/domain/lyrics/enhanced.ts";
import { parseTimed, serialize, shift } from "../src/domain/lyrics/lyrics.ts";

test("覆盖更新整条时间轴，清理旧译文产生的重复行，保留副歌和校音", () => {
  const old = parseTimed(
    "[00:00]二人\n[00:00.40]二人\n[00:01]二人\n[00:54]二人",
  );
  for (const l of old) l.zh = "两人";
  old[1].note = "练发音";
  old[1].ruby = [{ start: 0, end: 2, source: "manual", reading: "ふたり" }];
  old[3].grade = "已唱顺";
  const draft = parseTimed("[00:01.2]二人\n[00:55]二人");
  const { merged, lost } = replaceLyrics(old, draft);
  assert.equal(lost, 0);
  assert.deepEqual(
    merged.map((l) => [l.id, l.a, l.b]),
    [
      [old[1].id, 1200, 55000],
      [old[3].id, 55000, 0],
    ],
  );
  assert.equal(merged[0].note, "练发音");
  assert.deepEqual(merged[0].ruby, old[1].ruby);
  assert.equal(merged[1].grade, "已唱顺");
  assert.deepEqual(replaceLyrics(merged, draft).merged, merged);
});
test("同时间更换原文，独立时间点保留，无法匹配的个人记录计入提醒", () => {
  const [old, marker] = parseTimed("[00:01]雨\n[00:03]空");
  old.note = "练习";
  marker.jp = "";
  marker.note = "间奏";
  const [next] = parseTimed("[00:01]風");
  const result = replaceLyrics([old, marker], [next]);
  assert.equal(result.lost, 1);
  assert.deepEqual(result.merged, [next, marker]);
});
const raw =
  "[1200,2000](1200,800,0)雨(2000,1200,0)だ\n[4100,500](4100,500,0)空";
test("网易云 YRC 逐字转换、翻译与导出", () => {
  const m = candidate(
    { yrc: raw, wordTranslation: "[00:01.200]下雨了\n[00:04.100]天空" },
    "网易云音乐",
  );
  assert.ok(m.rich && m.translated);
  assert.equal(m.lines[0].zh, "下雨了");
  assert.equal(m.lines[0].jp, "雨だ");
  assert.equal(m.lines[0].b, 3200);
  assert.deepEqual(m.lines[0].cues, [
    [0, 0],
    [1, 800],
    [2, 2000],
  ]);
  assert.deepEqual(
    parseTimed(serialize(shift(m.lines, "1")))[0].cues,
    m.lines[0].cues,
  );
  assert.ok(
    rank(m) > rank(candidate({ syncedLyrics: "[00:01]雨だ" }, "LRCLIB")),
  );
});
test("译文缺行不串句，优先精确时间", () => {
  const rows = pairTranslation(
    parseTimed("[00:01]雨\n[00:01.5]空\n[00:03]風"),
    "[00:01.5]天空\n[00:03.2]风",
  );
  assert.deepEqual(
    rows.map((l) => l.zh),
    ["", "天空", "风"],
  );
});
test("补充逐字时间和翻译，保留手动记录", () => {
  const old = {
    ...parseTimed("[00:01.20]雨だ")[0],
    note: "练习",
    zh: "手动",
    kana: "あめだ",
  };
  const { upgrades, merged } = mergePreview(
    [old],
    pairTranslation(parseYrc(raw), "[00:01.20]雨"),
  );
  assert.equal(upgrades, 1);
  assert.deepEqual(merged[0], { ...old, cues: parseYrc(raw)[0].cues });
  assert.equal(merged.length, 2);
});
test("酷狗逐字时间相对句首，译文缺行时保留行号", () => {
  const m = candidate(
    {
      krc: "[1750,1400]<0,600,0>風<600,800,0>が\n[4000,1500]<0,1500,0>空\n[7000,700]<0,700,0>星",
      translatedRows: ["风", "", "星星"],
    },
    "酷狗音乐",
  );
  assert(m.translated && m.rich);
  assert.deepEqual(m.lines[0].cues, [
    [0, 0],
    [1, 600],
    [2, 1400],
  ]);
  assert.deepEqual(
    m.lines.map((l) => l.zh),
    ["风", "", "星星"],
  );
  assert.equal(m.lines[0].jp, "風が");
  assert.deepEqual(parseTimed(serialize(m.lines))[0].cues, m.lines[0].cues);
});
