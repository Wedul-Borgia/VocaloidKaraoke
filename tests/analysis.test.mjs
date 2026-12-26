import test from "node:test";
import assert from "node:assert/strict";
import {
  example,
  parseAnalysis,
  applyAnalysis,
  analyzedTokens,
  promptFor,
  inspect,
} from "../src/domain/reading/analysis.ts";
import { empty, sample, validate } from "../src/domain/model.ts";
import { phrases } from "../src/domain/reading/close-reading.ts";
import { describe } from "../src/domain/reading/study.ts";
import { replaceLyrics } from "../src/domain/lyrics/enhanced.ts";
const line = {
  ...empty(200),
  b: 4000,
  jp: example.jp,
  zh: "原译",
  note: "私人笔记",
  cues: [[1, 100]],
  ruby: [
    { start: 0, end: 1, reading: "わたくし", source: "manual" },
    { start: 2, end: 3, reading: "の", source: "file" },
  ],
};
test("整曲上下文不发送笔记，区分重复句，阻止异常覆盖", () => {
  const lines = [line, { ...line, id: "second" }];
  const prompt = promptFor(lines, [2], "标准");
  assert(!prompt.includes(line.note));
  assert.match(prompt, /需要返回的编号：2/);
  const input = [
    { n: 1, ...example, a: 999 },
    { n: 2, ...example },
  ];
  const result = parseAnalysis(
    "```json\n" + JSON.stringify({ lines: input }) + "\n```",
    lines,
  );
  assert.equal(result.good.size, 2);
  assert(!result.good.get(line.id).a);
  assert.equal(
    parseAnalysis(JSON.stringify([...input, input[0]]), lines).good.size,
    1,
  );
  for (const invalid of [
    { jp: "他" },
    { words: example.words.slice(1) },
    { grammar: [{}] },
    {
      words: [["私が飲み込まれる前に", "わたし", "私", "代词", "我", "我", ""]],
    },
  ]) {
    assert.equal(
      parseAnalysis(JSON.stringify([{ n: 1, ...example, ...invalid }]), lines)
        .errors.length,
      1,
    );
  }
});
test("整曲空 grammar 补为空数组，保留字符串内容并继续严格校验其他字段", () => {
  const summary = '引号 "grammar":, 以及逗号 ,} 不变';
  const first = JSON.stringify({
    n: 1,
    ...example,
    grammar: [],
    summary,
  }).replace('"grammar":[]', '"grammar" : ');
  const { grammar, ...rest } = example;
  const last = JSON.stringify({ n: 2, ...rest }).slice(0, -1) + ',"grammar":}';
  const lines = [line, { ...line, id: "second" }];
  const result = parseAnalysis('{"lines":[' + first + "," + last + "]}", lines);
  assert.equal(result.grammarFixed, 2);
  assert.equal(result.good.size, 2);
  assert.equal(result.good.get(line.id).summary, summary);
  assert.deepEqual(JSON.parse(result.correctedJson).lines[1].grammar, []);
  assert.deepEqual(result.good.get(line.id).grammar, []);
  assert.throws(
    () =>
      parseAnalysis(
        "[" + first.replace('"words":', '"structure":,"words":') + "]",
        lines,
      ),
    SyntaxError,
  );
  for (const grammar of [null, "", {}, [["无解释"]]]) {
    const bad = parseAnalysis(
      JSON.stringify([{ n: 1, ...example, grammar }]),
      lines,
    );
    assert.equal(bad.grammarFixed, 0);
    assert.equal(bad.errors.length, 1);
  }
  for (const depth of ["快速", "标准", "深度"])
    assert.match(promptFor(lines, [1, 2], depth), /"grammar":\[\]/);
});
test("原文、逐字打点、人工注音和文件读音不变，AI 仅标汉字", () => {
  const l = applyAnalysis(line, example);
  assert.deepEqual(l.cues, line.cues);
  assert.equal(l.zh, line.zh);
  assert.equal(l.note, line.note);
  assert.deepEqual(l.ruby.slice(0, 2), line.ruby);
  assert.deepEqual(
    l.ruby.map((r) => [l.jp.slice(r.start, r.end), r.reading]),
    [
      ["私", "わたくし"],
      ["飲", "の"],
      ["込", "こ"],
      ["前", "まえ"],
    ],
  );
  assert.deepEqual(applyAnalysis(l, example), l);
  assert.deepEqual(applyAnalysis(line, example, false, false).ruby, line.ruby);
  assert.equal(applyAnalysis(line, example, false).zh, example.zh);
  const words = analyzedTokens(example);
  assert.equal(describe(words[2]).base, "飲み込む");
  assert.equal(phrases(l, words, 0)[2].surface, "飲み込まれる");
});
test("JSON 备份往返、同句重新导入、原文不匹配拒绝加载", () => {
  const song = sample();
  const l = applyAnalysis(line, example);
  song.versions[0].lines = [l];
  const data = JSON.parse(JSON.stringify({ version: 1, songs: [song] }));
  assert.deepEqual(validate(data)[0].versions[0].lines[0].analysis, example);
  assert.deepEqual(replaceLyrics([l], [line]).merged[0].analysis, example);
  data.songs[0].versions[0].lines[0].jp = "違う";
  assert.throws(() => validate(data));
});

import {
  mergeWords,
  splitWord,
  repeatSuggestions,
} from "../src/domain/reading/analysis.ts";
test("拆合保留原文，汉字内部不猜读音", () => {
  const [left, right] = splitWord(example.words[2], 4);
  assert.deepEqual(
    [left[0], right[0], left[1], right[1]],
    ["飲み込ま", "れる", "のみこま", "れる"],
  );
  assert.deepEqual(
    mergeWords(left, right).slice(0, 2),
    example.words[2].slice(0, 2),
  );
  assert.equal(splitWord(["二人", "ふたり"], 1)[0][1], "");
});
test("相同原句自动复用，不复制校对状态，不混用冲突解释", () => {
  const lines = [
    { ...line, analysis: { ...example, reviewed: true } },
    { ...line, id: "two" },
    { ...line, id: "three" },
  ];
  assert.deepEqual(repeatSuggestions(lines, new Map()).get("two"), example);
  assert.equal(
    repeatSuggestions(
      lines,
      new Map([["two", { ...example, summary: "其他意思" }]]),
    ).size,
    0,
  );
  assert.equal(
    repeatSuggestions(
      lines,
      new Map([[line.id, { ...example, summary: "不覆盖" }]]),
    ).get("two").summary,
    example.summary,
  );
});
test("解析修复尾逗号，保留字符串内容，不信任外部校对标识", () => {
  const row = JSON.stringify({
    ...example,
    summary: "原文,]",
    n: 1,
    reviewed: true,
  });
  const a = parseAnalysis('{"lines":[' + row + ",],}", [line]).good.get(
    line.id,
  );
  assert.equal(a.summary, "原文,]");
  assert.equal(a.reviewed, undefined);
});
test("AI 省略尾空格、全角空格和制表符时保留原词界、时间与注音", () => {
  const jp = "　私が\t飲み込まれる  前に ";
  const source = { ...empty(), jp, cues: [[4, 1000]] };
  for (const returned of [jp, example.jp]) {
    const result = parseAnalysis(
      JSON.stringify([{ ...example, n: 1, jp: returned }]),
      [source],
    );
    assert.deepEqual(result.spacingFixed, [1]);
    const a = result.good.get(source.id);
    assert.equal(a.words.map((w) => w[0]).join(""), jp);
    const saved = applyAnalysis(source, a);
    assert.deepEqual(saved.cues, source.cues);
    assert.deepEqual(
      saved.ruby.map((r) => jp.slice(r.start, r.end)),
      ["私", "飲", "込", "前"],
    );
  }
  const bad = parseAnalysis(JSON.stringify([{ ...example, n: 1 }]), [
    { ...source, jp: jp + "。" },
  ]);
  assert.equal(bad.errors.length, 1);
  assert.deepEqual(bad.spacingFixed, []);
});
test("重复词和自动补空格后，定位原始 JSON 中第二个词的读音", () => {
  const jp = "オレンジ オレンジ";
  const word = ["オレンジ", "おれんじ", "オレンジ", "名词", "橙子", "", ""];
  const row = { n: 1, ...example, jp, words: [word, [...word]] };
  row.words[1][1] = "";
  const { errors } = parseAnalysis(JSON.stringify([row]), [{ ...line, jp }]);
  const { field, line: number } = errors[0].location;
  assert.equal(field, "words[1][1]");
  const source = JSON.stringify(row, null, 2).split("\n");
  assert.equal(source[number - 1].trim(), '"",');
  assert.equal(source[number - 2].trim(), '"オレンジ",');
});
