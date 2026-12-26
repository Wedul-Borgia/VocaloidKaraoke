import test from "node:test";
import assert from "node:assert/strict";
import { AudioTimeline, nearEnd } from "../src/features/alignment/video-audio.ts";

test("03:27.283 停报时继续保留 03:28 前的音频，普通缓冲不算片尾", () => {
  assert.equal(nearEnd(207283, 208000), true);
  assert.equal(nearEnd(206500, 208000), false);
  assert.equal(nearEnd(0, 800), false);
  const t = new AudioTimeline(208000);
  t.position(207283 * 12, 207283);
  t.put(207283 * 12, new Float32Array(717 * 12).fill(0.5));
  assert.equal(t.finish().at(-1), 0.5);
});

test("音频剪去播放前的等待，缓冲后恢复视频时间映射", () => {
  const t = new AudioTimeline(2000);
  t.position(7200, 100);
  t.put(0, new Float32Array(6000).fill(-1));
  t.put(6000, new Float32Array(12000).fill(0.5));
  t.position(18000, 1000);
  t.position(31200, 1100);
  t.put(30000, new Float32Array(12000).fill(0.25));
  t.position(42000, 2000);
  t.put(33000, new Float32Array(9000).fill(0.25));
  const data = t.finish();
  assert.equal(data.length, 24000);
  assert.equal(data[0], 0.5);
  assert.equal(data.at(-1), 0.25);
  assert.equal(data[12000], 0.25);
});
test("拒绝跳转、静音和录音不完整", () => {
  const t = new AudioTimeline(3000);
  t.position(1200, 100);
  assert.throws(() => t.finish(), /静音/);
  t.put(0, new Float32Array(800).fill(0.4));
  assert.throws(() => t.finish(), /不完整/);
  assert.throws(() => t.position(2400, 2500), /跳转/);
});
