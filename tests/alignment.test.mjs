import test from "node:test";
import assert from "node:assert/strict";
import { createDetector, detect } from "../src/domain/alignment/onsets.ts";
import { suggest, preview } from "../src/domain/alignment/alignment.ts";
import { parseTimed } from "../src/domain/lyrics/lyrics.ts";
import { blocks } from "../src/domain/reading/ruby.ts";

const rows = (lines) =>
  lines.map((line) => ({ line, parts: blocks(line, []) }));
function tones(starts, length = 14000) {
  const pcm = new Float32Array(length * 12);
  for (const start of starts)
    for (let i = 0; i < 7200; i++)
      pcm[start * 12 + i] = Math.sin((2 * Math.PI * i) / 50) * 0.6;
  return detect(pcm);
}
test("静音不生成建议，短促噪声不会当作持续起音", () => {
  const data = new Float32Array(24000);
  data[6500] = 1;
  assert.deepEqual(detect(data).attacks, []);
  const lines = parseTimed("[00:00]あ\n[00:01]い");
  assert(suggest(lines, tones([]), 1500).every((g) => !g.found && !g.strong));
});
test("不等量偏移、重复歌词、间奏、逐字时间和非破坏预览", () => {
  const audio = tones([
    600, 1600, 2600, 3600, 5300, 6300, 7300, 8300, 10200, 11200, 12200,
  ]);
  const lines = parseTimed(
    "[00:00]あいうえ\n[00:05]あいうえ\n[00:10]あいう\n[00:13]",
  );
  const baseline = structuredClone(lines);
  const guesses = suggest(lines, audio, 1500);
  assert.deepEqual(
    guesses.map((g) => g.start),
    [600, 5300, 10200],
  );
  assert(guesses.every((g) => g.strong));
  const changes = preview(
    rows(lines),
    audio,
    guesses,
    0,
    new Set([0, 1, 2]),
    true,
    15000,
  );
  assert.deepEqual(
    changes.map((c) => c.next.b),
    [4200, 8900, 12800],
  );
  assert(changes.every((c) => !c.blocked && c.hits >= 1));
  assert.deepEqual(lines, baseline);
  assert.equal(
    preview(rows(lines), audio, guesses, 0, new Set([0]), false, 15000)[0].next
      .cues,
    undefined,
  );
});
test("整段平移由逐字起音投票，保留原有相对时间、校音、笔记", () => {
  const [line] = parseTimed(
    "[00:01]<00:01>二人<00:02>で<00:03>歌う<00:04>よ\n[00:05]",
  );
  line.ruby = [
    {
      start: 0,
      end: 2,
      reading: "ふたり",
      beats: [250, 600],
      source: "manual",
    },
  ];
  line.note = "练习";
  const audio = tones([1230, 2230, 3230, 4230]);
  const guesses = suggest([line], audio, 1500, true);
  assert.equal(guesses[0].start, 1230);
  assert(guesses[0].strong);
  const [result] = preview(
    rows([line]),
    audio,
    guesses,
    0,
    new Set([0]),
    true,
    15000,
    true,
  );
  assert.deepEqual(result.next, { ...line, a: 1230, b: 5230 });
});
test("选区外的句子和未勾选的打点不被改写，阻止时间冲突和越界", () => {
  const lines = parseTimed("[00:01]あ\n[00:04]い\n[00:07]う\n[00:10]");
  const audio = tones([3700, 7600]);
  const guesses = suggest(lines.slice(1), audio, 1500);
  const list = preview(
    rows(lines),
    audio,
    guesses,
    1,
    new Set([0]),
    true,
    12000,
  );
  assert(list[0].blocked);
  assert.equal(list[1].next, lines[2]);
  assert(
    preview(rows(lines), audio, guesses, 1, new Set([1]), true, 7200)[1]
      .blocked,
  );
});
test("超出搜索半径的偏移不误匹配", () => {
  const lines = parseTimed("[00:00]空\n[00:04]月");
  const audio = tones([1000, 5000]);
  assert.deepEqual(
    suggest(lines, audio, 500).map((g) => g.start),
    [0, 4000],
  );
  assert.deepEqual(
    suggest(lines, audio, 1500).map((g) => g.start),
    [1000, 5000],
  );
});
test("分段频谱分析跨块保留起音和停顿，与整段分析一致", () => {
  const pcm = Float32Array.from({ length: 110567 }, (_, i) =>
    i % 17000 < 7500 ? Math.sin(i / 7) : 0,
  );
  const stream = createDetector(pcm.length);
  for (let i = 0; i < pcm.length; i += 1361)
    stream.append(pcm.subarray(i, i + 1361));
  assert.deepEqual(stream.finish(), detect(pcm));
});
