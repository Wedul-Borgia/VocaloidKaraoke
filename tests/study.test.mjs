import test from "node:test";
import assert from "node:assert/strict";
import {
  describe,
  grammar,
  dictionary,
  termMeaning,
  studyTokens,
} from "../src/domain/reading/study.ts";
import { sample, validate } from "../src/domain/model.ts";
import { protectedLine } from "../src/domain/lyrics/enhanced.ts";
import { analyze } from "../server/services/study-server.mjs";
import { verbParts } from "../src/domain/reading/study.ts";
test("复合词能拆回原句，保留活用、读音和词界", () => {
  const t = [
    "燃え広がっ",
    "モエヒロガッ",
    "燃え広がる",
    "動詞",
    "連用タ接続",
    "五段",
  ];
  assert.match(describe(t).meaning, /蔓延/);
  assert.match(describe(["紅", "クレナイ", "紅", "名詞"]).meaning, /红/);
  const parts = verbParts(t);
  assert.equal(parts.map((p) => p[0]).join(""), t[0]);
  assert.deepEqual(
    parts.map((p) => p[2]),
    ["燃える", "広がる"],
  );
  assert.equal(parts[1][4], t[4]);
  assert.equal(parts.map((p) => p[1]).join(""), describe(t).reading);
  assert.equal(verbParts([t[0], "特殊", ...t.slice(2)]), undefined);
  const pair = [
    ["舞い", "マイ", "舞う", "動詞"],
    ["散る", "チル", "散る", "動詞", "基本形", "五段"],
  ];
  assert.equal(studyTokens(pair)[0][2], "舞い散る");
  assert.equal(
    studyTokens([pair[0], [" ", "", " ", "記号"], pair[1]]).length,
    3,
  );
});
test("名词后的でも连读，动词后的で保留", () => {
  const tail = [
    ["で", "デ", "で", "助詞"],
    ["も", "モ", "も", "助詞"],
  ];
  const words = studyTokens([["明かり", "アカリ", "明かり", "名詞"], ...tail]);
  assert.equal(words[1][0], "でも");
  assert.equal(describe(words[1]).reading, "でも");
  assert.match(grammar(words)[0][1], /即使/);
  assert.equal(
    studyTokens([["読ん", "ヨン", "読む", "動詞"], ...tail]).length,
    3,
  );
});
test("歌词词义、原形、多音词和假名歧义", () => {
  const lookup = (s, r, base = s, pos = "名詞") =>
    describe([s, r, base, pos]).meaning;
  assert.match(lookup("仮初", "カリソメ"), /短暂/);
  assert.match(lookup("明かり", "アカリ"), /光亮/);
  assert.match(lookup("輝い", "カガヤイ", "輝く", "動詞"), /闪耀/);
  assert.match(lookup("かがやく", "カガヤク", "かがやく", "動詞"), /闪耀/);
  assert.equal(lookup("はし", "ハシ"), "");
  assert.equal(lookup("開く", "アク", "開く", "動詞"), "打开；开始营业");
  assert.equal(lookup("開く", "ヒラク", "開く", "動詞"), "开；开张");
  assert.match(lookup("でも", "デモ", "でも", "助詞"), /即使/);
});
test("旧收藏只回填空释义，不修改记录", () => {
  const saved = {
    ...describe(["明かり", "アカリ", "明かり", "名詞"]),
    meaning: "",
  };
  assert.match(termMeaning(saved), /光亮/);
  assert.equal(saved.meaning, "");
  assert.equal(termMeaning({ ...saved, meaning: "我的理解" }), "我的理解");
});
test("原形、助词读音和入门语法", () => {
  const t = describe([
    "追いかけ",
    "オイカケ",
    "追いかける",
    "動詞",
    "連用形",
    "一段",
  ]);
  assert.equal(t.reading, "おいかけ");
  assert.equal(t.base, "追いかける");
  assert.match(t.meaning, /追赶/);
  assert(
    dictionary(t.base).every((x) => decodeURIComponent(x[1]).includes(t.base)),
  );
  assert.equal(describe(["は", "ハ", "は", "助詞"]).reading, "わ");
  assert(
    grammar([
      ["会い", "", "会う", "動詞"],
      ["たい", "", "たい", "助動詞"],
    ]).some((x) => x[0] === "～たい"),
  );
});
test("独立收藏受替换保护，兼容旧备份，校验新备份", () => {
  const data = { version: 1, songs: [sample()] };
  validate(data);
  const l = data.songs[0].versions[0].lines[0];
  l.grammar = "";
  l.kana = "";
  l.zh = "";
  assert(!protectedLine(l));
  l.terms = [describe(["駅", "エキ", "駅", "名詞"])];
  assert(protectedLine(l));
  validate(JSON.parse(JSON.stringify(data)));
  l.terms[0].bookmarked = false;
  l.terms[0].meaning = "个人记录";
  const [song] = validate(JSON.parse(JSON.stringify(data)));
  assert.deepEqual(song.versions[0].lines[0].terms, l.terms);
  l.terms[0].bookmarked = "no";
  assert.throws(() => validate(data));
  l.terms[0].bookmarked = true;
  l.terms[0].learned = "no";
  assert.throws(() => validate(data));
});
test("四种适配器只发送指定文本，Ollama 不带云端密钥", async () => {
  for (const provider of ["Ollama", "OpenAI", "DeepSeek", "Gemini"]) {
    const local = provider === "Ollama";
    const out = await analyze(
      {
        provider,
        model: "test",
        lines: ["雨が降る"],
        target: "雨",
        key: "mock",
        note: "PRIVATE",
      },
      undefined,
      async (url, options) => {
        assert.equal(
          new URL(url).hostname,
          {
            Ollama: "127.0.0.1",
            OpenAI: "api.openai.com",
            DeepSeek: "api.deepseek.com",
            Gemini: "generativelanguage.googleapis.com",
          }[provider],
        );
        assert(!options.body.includes("PRIVATE"));
        assert.equal(
          options.headers.Authorization,
          local ? undefined : "Bearer mock",
        );
        const message = {
          content: JSON.stringify({
            items: [{ meaning: "雨", grammar: "名词", example: "雨だ。" }],
          }),
        };
        return Response.json(local ? { message } : { choices: [{ message }] });
      },
    );
    assert.equal(out[0].meaning, "雨");
  }
});
test("拒绝未知平台及不完整的分析", async () => {
  const data = { provider: "Ollama", model: "test", lines: ["空"], target: "" };
  await assert.rejects(analyze({ ...data, provider: "other" }), /input/);
  await assert.rejects(
    analyze(data, undefined, async () =>
      Response.json({ message: { content: '{"items":[]}' } }),
    ),
    /format/,
  );
});
