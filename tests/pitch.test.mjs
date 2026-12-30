import test from "node:test";
import assert from "node:assert/strict";
import {
  pitchStats,
  cleanPitch,
  comparePitch,
  cents,
} from "../src/domain/pitch.ts";
const track = (values) => ({
  hz: Float32Array.from(values),
  confidence: new Float32Array(values.length).fill(0.97),
});
const flat = (n, value) => Array(n).fill(value);
test("排除单帧尖峰，保留无声间隔，平稳段不能越过断点", () => {
  const t = cleanPitch(
    track([0, 220, 220, 440, 220, 220, 220, 0, 0, 330, 330]),
  );
  assert.equal(t.hz[3], 0);
  assert.deepEqual(pitchStats(t), {
    first: 30,
    lo: 220,
    hi: 330,
    voiced: 140,
    reliable: 140,
    longest: 60,
  });
  assert.equal(pitchStats(track([0, 0])).voiced, 0);
});
test("偏高与偏低独立统计，提前停止不拉伸", () => {
  const a = track([
    ...flat(14, 440 * 2 ** (1 / 12)),
    ...flat(13, 440 * 2 ** (-1 / 12)),
  ]);
  const b = track(flat(250, 440));
  const result = comparePitch(a, b);
  assert.equal(result.overlap, 540);
  assert.deepEqual(result.issues, [
    { start: 0, end: 280, mean: 100 },
    { start: 280, end: 540, mean: -100 },
  ]);
  assert.equal(cents(440, 220), 1200);
});
test("置信度低、重叠过短、整体移调和短暂偏差不作高低建议", () => {
  const low = track(flat(30, 240));
  low.confidence.fill(0.7);
  const ref = track(flat(30, 220));
  assert.equal(comparePitch(low, ref).overlap, 0);
  assert.ok(comparePitch(track(flat(19, 240)), ref).warning);
  assert.ok(comparePitch(track(flat(30, 440)), ref).warning);
  assert.deepEqual(
    comparePitch(track([...flat(11, 250), ...flat(19, 220)]), ref).issues,
    [],
  );
});
