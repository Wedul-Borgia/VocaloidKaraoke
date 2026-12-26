import test from "node:test";
import assert from "node:assert/strict";
import { align, annotate } from "../src/domain/reading/reading-parts.ts";
test("汉字与送假名分开", () => {
  assert.deepEqual(align("追いかけて", "オイカケテ"), [
    { base: "追", reading: "お" },
    { base: "いかけて" },
  ]);
  assert.deepEqual(align("お祝い", "おいわい"), [
    { base: "お" },
    { base: "祝", reading: "いわ" },
    { base: "い" },
  ]);
  assert.deepEqual(
    align("取り戻す", "とりもどす").map((x) => x.reading),
    ["と", undefined, "もど", undefined],
  );
});
test("手填读音优先，未知词保留原文", () => {
  assert.deepEqual(
    annotate(
      "明日へ",
      [
        ["明日", "アシタ"],
        ["へ", "ヘ"],
      ],
      "あすへ",
    ),
    [{ base: "明日", reading: "あす" }, { base: "へ" }],
  );
  assert.deepEqual(annotate("カナ ABC", []), [{ base: "カナ ABC" }]);
});
test("空格两边的注音不能相互挪用", () => {
  assert.deepEqual(
    align("約束 契り", "やくそく ちぎり")
      .filter((x) => x.reading)
      .map((x) => x.reading),
    ["やくそく", "ちぎ"],
  );
});
