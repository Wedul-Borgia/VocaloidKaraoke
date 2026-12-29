import assert from "node:assert/strict";
import test from "node:test";
import {
  vocalLine,
  vocalFrame,
  interpolate,
} from "../src/features/companion/performance.ts";
const lyric = {
  jp: "歌う！",
  kana: "",
  a: 1000,
  b: 2500,
  cues: [
    [1, 800],
    [2, 1200],
  ],
  ruby: [{ start: 0, end: 1, reading: "うた", beats: [250], source: "manual" }],
};
test("伴唱沿用手动假名节拍、逐字时间，标点和停顿闭嘴", () => {
  const phrase = vocalLine(lyric, [], 15000);
  assert.deepEqual(
    phrase.units.map((c) => [c.label, c.start, c.end]),
    [
      ["う", 1000, 1250],
      ["た", 1250, 1800],
      ["う", 1800, 2200],
      ["！", 2200, 2500],
    ],
  );
  const frame = (ms) => vocalFrame(ms, phrase, {});
  assert.equal(frame(1250).mouth, 0);
  assert(frame(1450).mouth > frame(1120).mouth);
  assert.equal(frame(2300).mouth, 0);
  assert.equal(frame(2500).phase, "idle");
  assert.equal(frame(null).mouth, 0);
  assert.notEqual(frame(1560).sway, frame(1030).sway);
});
test("前奏、间奏、换气和尾奏区分，临近起唱收起动作", () => {
  const rest = { previousEnd: 5000, nextStart: 9000 };
  const sample = (ms, r = rest) => vocalFrame(ms, undefined, r);
  assert.equal(sample(5500).phase, "interlude");
  assert.equal(sample(5500).mouth, 0);
  assert.equal(sample(2300, { nextStart: 9000 }).phase, "intro");
  assert.equal(sample(8500).phase, "gap");
  assert.equal(
    sample(6700, { previousEnd: 6000, nextStart: 8100 }).phase,
    "idle",
  );
  assert.equal(sample(9900, {}).phase, "idle");
  assert.equal(sample(null).phase, "idle");
});
test("校准后的时钟随速率插值，拖动回跳不累积，暂停与缓冲停止", () => {
  const t = { position: 2400, playing: true, stamp: 1000, rate: 1.5 };
  assert.equal(interpolate(t, 1080), 2520);
  assert.equal(interpolate({ ...t, position: 500 }, 1020), 530);
  assert.equal(interpolate({ ...t, playing: false }, 1040), null);
  assert.equal(interpolate(t, 1400), null);
});
