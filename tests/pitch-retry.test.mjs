import test from "node:test";
import assert from "node:assert/strict";
import {
  retryWindow,
  slicePitch,
  retryChange,
} from "../src/domain/pitchRetry.ts";
const track = (n, c = 0) => ({
  hz: new Float32Array(n).fill(440 * 2 ** (c / 1200)),
  confidence: new Float32Array(n).fill(1),
});
const issue = { start: 1600, end: 2400, mean: 90 };
test("上下文按较短音轨截断，取样点与目标保持对齐", () => {
  const { from, to, target } = retryWindow(issue, 2567);
  assert.deepEqual(
    [from, to, target.start, target.end],
    [800, 2560, 800, 1600],
  );
  const data = track(200);
  data.hz[80] = 380;
  const part = slicePitch(data, from, to);
  assert.equal(part.hz.length, 88);
  assert.equal(part.hz[target.start / 20], 380);
  assert.equal(retryWindow({ ...issue, start: 40 }, 4000).from, 0);
});
test("只比较偏差区间的共同清晰帧，正负不抵消，能报告变差", () => {
  const before = track(160, 90),
    after = track(160, 500),
    ref = track(160);
  after.hz.set(track(20, 30).hz, 80);
  after.hz.set(track(20, -30).hz, 100);
  after.confidence[82] = 0.8;
  before.hz[83] = 0;
  ref.hz[84] = 0;
  assert.deepEqual(retryChange(issue, before, after, ref), {
    overlap: 740,
    previous: 90,
    current: 30,
    change: 60,
  });
  assert.equal(retryChange(issue, after, before, ref).change, -60);
});
test("提前停止、静音、跨八度不能报改善，最短偏差仍能比较", () => {
  const before = track(160, 90),
    ref = track(160);
  for (const after of [track(90), track(160, 1200), track(160)]) {
    if (after.hz[0] === 440 && after.hz.length === 160) after.hz.fill(0);
    assert.ok(retryChange(issue, before, after, ref).warning);
  }
  assert.equal(
    retryChange({ ...issue, end: 1840 }, before, track(160), ref).change,
    90,
  );
});
