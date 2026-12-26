import test from "node:test";
import assert from "node:assert/strict";
import { example, parseAnalysis, promptFor } from "../src/domain/reading/analysis.ts";
import {
  planBatch,
  mergeRepairs,
  restoreDraft,
  recoverRows,
} from "../src/domain/reading/analysis-batches.ts";
const lines = Array.from({ length: 14 }, (_, i) => ({
  id: "id" + i,
  jp: i === 13 ? example.jp : i === 0 ? example.jp : "行" + (i + 1),
  note: "私人笔记",
}));
const row = { n: 1, ...example };
test("批次去重、保留编号、暂存后继续，不合并冲突解释", () => {
  const requested = lines.map((_, i) => i + 1);
  assert.equal(
    planBatch(lines, requested, new Map(), true, 5).pending.length,
    13,
  );
  assert.equal(
    planBatch(lines, requested, new Map(), false, 0).pending.length,
    14,
  );
  const plan = planBatch(
    lines,
    requested,
    new Map([[lines[0].id, example]]),
    true,
    5,
  );
  assert.deepEqual(plan.target, [2, 3, 4, 5, 6]);
  assert.equal(plan.duplicates, 1);
  const conflict = [
    { ...lines[0], analysis: example },
    { ...lines[13], analysis: { ...example, zh: "不同" } },
    { id: "x", jp: example.jp },
    { id: "y", jp: example.jp },
  ];
  assert.deepEqual(
    planBatch(conflict, [3, 4], new Map(), true, 5).target,
    [3, 4],
  );
});
test("相邻上下文只带目标前后两句，保留原编号", () => {
  const prompt = promptFor(lines, [6], "深度", true);
  assert(!prompt.includes("私人笔记"));
  const context = JSON.parse(prompt.split("目标句及前后各两句：")[1]);
  assert.deepEqual(
    context.map((x) => x.n),
    [4, 5, 6, 7, 8],
  );
});
test("截断时提取完整对象，字符串括号与转义不干扰", () => {
  const data = { ...row, summary: '中间有 } { 和 "转义", ]' };
  assert.deepEqual(recoverRows("~~~"), []);
  assert.deepEqual(
    recoverRows('{"lines":[' + JSON.stringify(data) + ',{"n":2,"words":[['),
    [data],
  );
  assert.deepEqual(recoverRows('[{"n":1, "jp":"未结束'), []);
});
test("补答只替换允许的行，原数据不可被越界覆盖", () => {
  const bad = [row, { n: 14, ...example, grammar: null }];
  const good = { ...row, n: 14 };
  assert.throws(
    () => mergeRepairs(lines, bad, [14], JSON.stringify([row])),
    /不在/,
  );
  assert.throws(
    () => mergeRepairs(lines, bad, [14], JSON.stringify([bad[1]])),
    /grammar/,
  );
  const repaired = mergeRepairs(lines, bad, [14], JSON.stringify([good]));
  assert.equal(parseAnalysis(repaired, lines).good.size, 2);
  assert.deepEqual(JSON.parse(repaired).lines[0], row);
});
test("草稿按句 ID 和原文恢复，忽略已修改和已移除的行", () => {
  const data = JSON.stringify({
    rows: [
      { id: "id0", analysis: example },
      { id: "id13", analysis: example },
    ],
  });
  assert.equal(restoreDraft(data, [lines[13], lines[0]]).size, 2);
  assert.equal(restoreDraft(data, [{ ...lines[0], jp: "新歌词" }]).size, 0);
});
