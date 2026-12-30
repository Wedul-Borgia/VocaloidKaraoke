import test from "node:test";
import assert from "node:assert/strict";
import {
  clampShift,
  previewSpan,
  signalLevel,
  inputAdvice,
} from "../src/domain/calibration.ts";
import { envelope } from "../src/domain/recording.ts";
import { pitchStats } from "../src/domain/pitch.ts";
test("校准十毫秒步长，保护短录音及时间轴边界", () => {
  assert.equal(clampShift(-1100, 180, 3000), -80);
  assert.equal(clampShift(159, 3000, 3000), 160);
  assert.equal(clampShift(9999, 3000, 3000), 1000);
  assert.equal(clampShift(-900, 80, 100), 0);
  assert.equal(clampShift(NaN, 2500, 5000), 0);
});
test("试听与波形共享正负偏移，空白不拉伸", () => {
  assert.deepEqual(previewSpan(0, 1000, 100, 900), {
    delay: 100,
    offset: 0,
    length: 900,
  });
  assert.deepEqual(previewSpan(0, 1000, -100, 900), {
    delay: 0,
    offset: 100,
    length: 800,
  });
  assert.deepEqual(previewSpan(3100, 1000, 100, 3300), {
    delay: 0,
    offset: 3000,
    length: 300,
  });
  const pcm = Float32Array.from([1, 0, 1, 0]);
  assert.deepEqual(envelope(pcm, 1000, -1, 4, 4), [0, 1, 0, 1]);
  assert.deepEqual(envelope(pcm, 1000, 1, 4, 4), [0, 1, 0, 0]);
});
test("电平检测区分输入弱、过载、底噪高和正常", () => {
  const a = (n) => Array(10).fill(n);
  assert.deepEqual(signalLevel(new Float32Array(2)), { peak: 0, db: -100 });
  assert.equal(signalLevel(Float32Array.from([0.5, -0.5])).db, -6);
  assert.match(inputAdvice(a(-60), a(-50), 0.01).message, /较弱/);
  assert.match(inputAdvice(a(-60), a(-10), 1).message, /上限/);
  assert.match(inputAdvice(a(-30), a(-25), 0.25).message, /接近/);
  assert.match(inputAdvice(a(-60), a(-18), 0.3).message, /合适/);
});
test("可辨时长和高可信时长分别统计，静音不参与", () => {
  const stats = pitchStats({
    hz: Float32Array.of(440, 440, 0, 440),
    confidence: Float32Array.of(0.97, 0.88, 0.99, 0.93),
  });
  assert.equal(stats.reliable, 40);
  assert.equal(stats.voiced, 60);
});
