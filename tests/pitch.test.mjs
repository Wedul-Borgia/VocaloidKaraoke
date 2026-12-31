import test from "node:test";
import assert from "node:assert/strict";
import {
  pitchStats, vocalProfile, nearestCents, note, semitone,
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

test("音名、实时音分与常用音域排除极端值和低可信帧", () => {
  assert.equal(note(semitone(440)), "A4");
  assert.equal(note(semitone(220)), "A3");
  assert.equal(nearestCents(440 * 2 ** (-23/1200)), -23);
  const t = track([100,...flat(49,220),...flat(50,440),900,...flat(40,880)]);
  t.confidence.fill(0.2,101);
  const profile = vocalProfile(t);
  assert.equal(profile.low.label, "A3");
  assert.equal(profile.high.label, "A4");
  assert.equal(profile.span, 12);
  assert.equal(profile.duration,2020);
  assert.equal(t.hz[Math.floor(profile.high.at/20)],440);
  assert.equal(vocalProfile(track(flat(19,220))),undefined);
});
test("偏差分布只纳入共同可信帧且不重复计时", () => {
  const t = track([...flat(10,220),...flat(5,240),...flat(4,200),440,0,220]);
  t.confidence[21]=0.5;
  const ref = track(flat(22,220));
  const {distribution:d,overlap} = comparePitch(t,ref);
  assert.equal(overlap,400);
  assert.deepEqual([d.low,d.near,d.high,d.far],[80,200,100,20]);
  assert.equal(d.low+d.near+d.high+d.far,overlap);
  assert.equal(comparePitch(track(flat(22,440)),ref).distribution,undefined);
});
