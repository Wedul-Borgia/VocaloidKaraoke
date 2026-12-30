import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createLivePitch,
  liveSeconds,
} from "../src/features/recording/livePitch.ts";
import { hop } from "../src/domain/pitch.ts";

function fixture(t) {
  const original = globalThis.Worker;
  t.after(() => {
    globalThis.Worker = original;
  });
  let worker;
  const requests = [];
  globalThis.Worker = class {
    constructor() {
      worker = this;
    }
    postMessage(msg, transfer) {
      requests.push(structuredClone(msg, { transfer }));
    }
    terminate() {
      this.closed = true;
    }
  };
  const rate = 44100;
  const live = createLivePitch(rate);
  const chunks = [];
  let size = 0;
  const read = (ms) => {
    const end = Math.round((rate * ms) / 1000);
    while (size < end) {
      const chunk = new Float32Array(
        Math.min(size ? 1024 : 313, end - size),
      ).fill(0.18);
      chunks.push(chunk);
      size += chunk.length;
    }
    const history = live.read(chunks, size);
    assert.equal(chunks[0].length, 313);
    assert.equal(chunks.at(-1).at(-1), Math.fround(0.18));
    return history;
  };
  function reply(f = 440, score = 0.98) {
    const { frames } = requests.at(-1);
    worker.onmessage({
      data: {
        hz: new Float32Array(frames).fill(f),
        confidence: new Float32Array(frames).fill(score),
      },
    });
  }
  return { read, reply, live, requests, worker };
}
test("实时音高对齐录音时钟，低置信度与孤立读数留白，不转移录音", (t) => {
  const { read, reply, live, requests, worker } = fixture(t);
  assert.equal(read(60).length, (liveSeconds * 1000) / hop);
  assert.equal(requests[0].first, 10);
  reply();
  const first = read(120);
  assert.equal(first.at(-1), 440);
  reply(330, 0.91);
  assert.equal(read(180).at(-1), 0);
  reply(220);
  assert.deepEqual(
    [...read(240).slice(-8)],
    [440, 440, 0, 0, 0, 220, 220, 220],
  );
  assert.equal(first.at(-1), 440);
  live.close();
  assert(worker.closed);
});
test("检测滞后时不堆积，过期帧留白，恢复后只取最新音频", (t) => {
  const { read, reply, requests, worker } = fixture(t);
  read(120);
  reply();
  read(180);
  assert.equal(read(500).at(-1), 0);
  assert(!read(5000).some(Boolean));
  assert.equal(requests.length, 2);
  reply();
  assert(!read(5100).some(Boolean));
  assert(requests.at(-1).pcm.length < 0.22 * 44100);
  reply(220);
  const recent = read(5160);
  assert.equal(recent.at(-1), 220);
  assert(!recent.includes(440));
  worker.onerror({ preventDefault() {} });
  assert(worker.closed);
  assert.equal(read(5220), null);
});
