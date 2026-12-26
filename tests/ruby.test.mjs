import test from "node:test";
import assert from "node:assert/strict";
import { lyricTokens, blocks, replaceRuby, mora } from "../src/domain/reading/ruby.ts";
import { parseTimed } from "../src/domain/lyrics/lyrics.ts";
import { serializeRuby } from "../src/domain/lyrics/ruby-format.ts";
import { protectedLine, mergePreview } from "../src/domain/lyrics/enhanced.ts";
import { validate, sample } from "../src/domain/model.ts";
import { analyze } from "../server/services/study-server.mjs";

test("歌词人数读法尊重分词边界", () => {
  const tokens = (s) =>
    lyricTokens(s.split(" ").map((t) => [t, "元"])).map(([base, r]) => [
      base,
      r,
    ]);
  assert.deepEqual(tokens("二 人 きり 一 人"), [
    ["二人", "フタリ"],
    ["きり", "元"],
    ["一人", "ヒトリ"],
  ]);
  for (const s of [
    "十 二 人",
    "二人三脚",
    "一人称",
    "二人称",
    "二 人前",
    "第 一 人 者",
  ])
    assert(tokens(s).every((t) => t[1] === "元"));
  assert.deepEqual(mora("きょう"), ["きょ", "う"]);
});
test("同句异读与假名分拍可往返，保留原文、空格、逐字时间", () => {
  const raw =
    "[00:18:00]二[00:18:40]人[00:19:00] [00:19:00]二[00:19:50]人[00:20:00]\n@Ruby1=二人,ふ[00:00:25]た[00:00:60]り,[00:18:00],[00:19:00]\n@Ruby2=二人,ににん,[00:19:00],[00:20:00]";
  const [line] = parseTimed(raw);
  assert.equal(line.jp, "二人 二人");
  assert.equal(line.b, 20000);
  assert.deepEqual(
    line.ruby.map((r) => [r.start, r.reading]),
    [
      [0, "ふたり"],
      [3, "ににん"],
    ],
  );
  assert.deepEqual(line.ruby[0].beats, [250, 600]);
  const [again] = parseTimed(
    serializeRuby([{ line, parts: blocks(line, []) }]),
  );
  assert.deepEqual(again.ruby, line.ruby);
  assert.deepEqual(again.cues, line.cues);
  assert.equal(again.jp, line.jp);
  const corrected = replaceRuby(line, 3, 5, {
    start: 3,
    end: 5,
    reading: "",
    source: "manual",
  });
  assert(protectedLine(corrected));
  assert.equal(mergePreview([corrected], [line]).merged[0].ruby[1].reading, "");
  assert.equal(
    mergePreview([{ ...line, ruby: undefined }], [line]).upgrades,
    1,
  );
  assert.deepEqual(
    parseTimed(
      serializeRuby([{ line: corrected, parts: blocks(corrected, []) }]),
    )[0].ruby.map((x) => x.reading),
    ["ふたり", ""],
  );
});
test("旧备份、新注音与损坏的范围", () => {
  const data = { version: 1, songs: [sample()] };
  validate(data);
  const l = data.songs[0].versions[0].lines[0];
  l.ruby = [
    { start: 0, end: 1, source: "manual", reading: "えき", beats: [220] },
  ];
  validate(data);
  l.ruby.push({ ...l.ruby[0] });
  assert.throws(() => validate(data));
  l.ruby.pop();
  l.ruby[0].beats = [-1];
  assert.throws(() => validate(data));
});
test("AI 仅返回建议，校验目标位置", async () => {
  const input = {
    provider: "Ollama",
    model: "mock",
    target: "二人",
    lines: ["二人で"],
    offset: 0,
    review: true,
  };
  const send = async () =>
    Response.json({
      message: { content: JSON.stringify({ items: [{ reading: "ふたり" }] }) },
    });
  assert.deepEqual(await analyze(input, undefined, send), [
    { reading: "ふたり" },
  ]);
  await assert.rejects(
    analyze({ ...input, offset: 1 }, undefined, send),
    /input/,
  );
});
