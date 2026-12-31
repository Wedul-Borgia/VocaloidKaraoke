import test from "node:test";
import assert from "node:assert/strict";
import { validMotion, readMotions } from "../src/features/companion/motions.ts";

const motion = {
  Meta: {Duration:1, CurveCount:1, TotalPointCount:2, TotalSegmentCount:1},
  Curves:[{Target:"Parameter", Id:"ParamAngleX", Segments:[0,0,0,1,2]}],
};
test("motion parser rejects truncated segments and inconsistent counts", () => {
  assert.ok(validMotion(motion));
  for (const Segments of [[0,0,1,1,2], [0,0,5,1,2], [0,0,0,-1,1], [0,0,0,1,NaN]]) {
    assert.ok(!validMotion({...motion, Curves:[{...motion.Curves[0], Segments}]}));
  }
  assert.ok(!validMotion({...motion, Meta:{...motion.Meta, TotalPointCount:10}}));
});
test("invalid optional files do not hide valid motions under the selected root", async () => {
  const file = new File([JSON.stringify(motion)], "test.motion3.json");
  const files = new Map([
    ["a/bad.motion3.json", new File(["{"], "bad.motion3.json")],
    ["b/test.motion3.json", file], ["a/动作/test.motion3.json", file],
  ]);
  assert.deepEqual((await readMotions(files,"a/")).map(m=>m.name), ["动作/test"]);
});
