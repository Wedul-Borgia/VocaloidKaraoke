import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";
import {
  trainingWindow,
  trainingSummary,
  trainingTarget,
  currentTarget,
} from "../src/domain/training.ts";

test("training clips apply calibration before pre-roll, never extend the end or include notes", () => {
  const v = sample().versions[0],
    l = v.lines[1];
  v.lyricLeadMs = 300;
  assert.deepEqual(trainingWindow(v, l, 9000, 2000), { a: 2700, b: 9000 });
  assert.deepEqual(trainingWindow(v, v.lines[0], 15000, 3000), {
    a: 0,
    b: 4700,
  });
  v.lyricLeadMs = -300;
  assert.deepEqual(trainingWindow(v, l, 0, 1000), { a: 4300, b: 10300 });
  assert.equal(trainingWindow(v, l, 5000, 2000), undefined);
  assert.equal(trainingWindow(v, { ...l, jp: " " }, 0, 0), undefined);
  assert.equal(trainingWindow(v, { ...v.lines.at(-1), b: 0 }, 0, 0), undefined);
});

test("a retry keeps skipped, unrated and unfinished targets and compares with the latest grade", () => {
  const s = sample(),
    v = s.versions[0];
  const items = ["还会卡", "能跟唱", "还会卡", "", "能跟唱"].map((before, i) =>
    trainingTarget({
      s,
      v,
      l: { ...v.lines[0], id: String(i), grade: before },
    }),
  );
  const round = {
    items,
    answers: ["能跟唱", "已唱顺", "", "已唱顺"],
    lead: 1000,
    passes: 3,
    gap: 1000,
  };
  const { rated, smooth, improved, retry } = trainingSummary(round);
  assert.equal(rated, 3);
  assert.equal(smooth, 2);
  assert.deepEqual(
    improved.map((x) => [x.id, x.before, x.after]),
    [
      ["0", "还会卡", "能跟唱"],
      ["1", "能跟唱", "已唱顺"],
    ],
  );
  assert.deepEqual(
    retry.map((x) => [x.id, x.before]),
    [
      ["0", "能跟唱"],
      ["2", "还会卡"],
      ["4", "能跟唱"],
    ],
  );
  assert.equal(items[0].before, "还会卡");
  assert.equal(currentTarget(round).id, "4");
  assert.equal(
    currentTarget({ ...round, answers: [...round.answers, "已唱顺"] }).id,
    "4",
  );
});
