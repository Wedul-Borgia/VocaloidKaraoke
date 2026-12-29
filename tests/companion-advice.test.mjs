import test from "node:test";
import assert from "node:assert/strict";
import {
  lineAdvice,
  studyWord,
  ratingAdvice,
  versionAdvice,
} from "../src/features/companion/advice.ts";
import { sample } from "../src/domain/model.ts";

test("首页选句优先当前版本卡句，按日文行统计唱顺", () => {
  const [a, b, c] = sample().versions[0].lines;
  b.grade = "已唱顺";
  c.grade = "还会卡";
  const lines = [a, b, c, { ...a, jp: "", grade: "已唱顺" }];
  const advice = versionAdvice(lines, a);
  assert.equal(advice.focus, c);
  assert.match(advice.progress, /共 3 句.*1 句唱顺/);
  assert.equal(versionAdvice([]).focus, undefined);
});
test("助手优先未掌握的同词形生词，跳过失配和取消收藏的词", () => {
  const line = sample().versions[0].lines[0];
  const tokens = [["駅"], ["時計"], ["鳴る"]];
  line.terms = [
    { surface: "駅", base: "駅", bookmarked: false },
    { surface: "鳴る", base: "鳴る" },
  ];
  const pick = () => studyWord(line, tokens, (t) => t[0]);
  assert.equal(pick(), tokens[2]);
  line.terms[1].base = "別";
  assert.equal(pick(), tokens[1]);
  assert.equal(
    studyWord(line, [], (t) => t[0]),
    undefined,
  );
});
test("学习建议只引用已保存内容，缺少精读时有回退", () => {
  const line = sample().versions[0].lines[0];
  assert.equal(lineAdvice(line).meaning, line.zh);
  assert.equal(lineAdvice(line).grammar, line.grammar);
  line.analysis = { summary: "已保存的句意", grammar: [["が", "标记主语"]] };
  assert.deepEqual(lineAdvice(line), {
    meaning: "已保存的句意",
    grammar: "が · 标记主语",
  });
  assert.match(
    lineAdvice({ ...line, analysis: undefined, zh: "", grammar: "" }).meaning,
    /还没有/,
  );
});
test("练习反馈尊重自评和取消，末句不跳转", () => {
  assert.equal(ratingAdvice("还会卡", "", true), undefined);
  assert.equal(ratingAdvice("", "还会卡", true).action, "read");
  assert.match(ratingAdvice("还会卡", "能跟唱", true).text, /从还会卡/);
  assert.equal(ratingAdvice("", "已唱顺", false).action, "none");
  assert.equal(ratingAdvice("", "已唱顺", true).action, "next");
});
