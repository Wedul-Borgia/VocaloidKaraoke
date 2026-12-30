import assert from "node:assert/strict";
import test from "node:test";
import { empty } from "../src/domain/model.ts";
import { fragmentTrack } from "../src/domain/fragment.ts";
import { pronunciation, tapResult } from "../src/domain/pronunciation.ts";
function plan(jp, props = {}, tokens = [], span, lead = 0, custom) {
  const line = { ...empty(1000), b: 4000, jp, ...props };
  const t = fragmentTrack([line], line, tokens, lead, 6000);
  return pronunciation(
    line,
    tokens,
    t,
    span ?? { from: 0, to: t.chars.length - 1 },
    custom,
  );
}
test("拗音、长音、拨音和促音，忽略标点和空格", () => {
  const x = plan("きょう、キット ンカー！");
  assert.deepEqual(
    x.beats.map((t) => t.kana),
    ["きょ", "う", "き", "っ", "と", "ん", "か", "ー"],
  );
  for (const [i, key] of [
    [0, "拗音"],
    [1, "长音提示"],
    [3, "促音"],
    [5, "拨音"],
    [7, "长音"],
  ])
    assert.ok(x.beats[i].hint.includes(key));
  assert.ok(x.estimated && !x.missing);
});
test("手动读音、假名打点、校准和反向选段", () => {
  const t = plan(
    "今日だ",
    {
      ruby: [
        { start: 0, end: 2, reading: "きょう", source: "manual", beats: [370] },
      ],
      cues: [[2, 1400]],
    },
    [],
    { from: 1, to: 0 },
    250,
  );
  assert.deepEqual(
    t.beats.map((u) => [u.kana, u.a, u.b]),
    [
      ["きょ", 750, 1120],
      ["う", 1120, 2150],
    ],
  );
  assert.equal(t.estimated, false);
});
test("选择组词的一部分或小假名时保留完整读音", () => {
  const p = plan("時計", { kana: "とけい" }, [], { from: 1, to: 1 });
  assert.equal(p.text, "時計");
  assert.ok(p.expanded);
  const t = plan("きゃく", {}, [], { from: 1, to: 1 });
  assert.deepEqual(
    t.beats.map((b) => b.kana),
    ["きゃ"],
  );
  assert.equal(t.text, "きゃ");
});
test("仅助词转换读音，未注音汉字不猜读", () => {
  const t = plan("ははを", {}, [
    ["は", "ハ", "は", "名詞"],
    ["は", "ハ", "は", "助詞"],
    ["を", "ヲ", "を", "助詞"],
  ]);
  assert.deepEqual(
    t.beats.map((u) => u.kana),
    ["は", "わ", "お"],
  );
  assert.equal(plan("ABC!?"), undefined);
  assert.equal(plan("雲と").missing, true);
});
test("片段微调裁剪只影响本次可练音拍", () => {
  const t = plan("かな", {}, [], undefined, 0, { a: 2600, b: 3300 });
  assert.deepEqual(
    t.beats.map((u) => [u.kana, u.a, u.b]),
    [["な", 2600, 3300]],
  );
});
test("按拍按相邻目标取较窄时间窗，重复点击不计两次", () => {
  const targets = [0, 250, 800];
  const first = tapResult(targets, [null, null, null], -64);
  assert.deepEqual(first, [-64, null, null]);
  assert.equal(tapResult(targets, first, 20), first);
  assert.equal(tapResult(targets, first, 600), first);
  assert.deepEqual(tapResult(targets, first, 305), [-64, 55, null]);
});
