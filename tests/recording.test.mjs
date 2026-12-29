import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../src/domain/model.ts";
import { envelope, recordRange, voiceWav } from "../src/domain/recording.ts";

test("recording bounds keep whole tracks independent of lyric calibration", () => {
  const v = sample().versions[0],
    [one, two, three] = v.lines;
  v.lyricLeadMs = 250;
  assert.deepEqual(recordRange(v, 15000), { a: 0, b: 15000 });
  assert.deepEqual(recordRange(v, 15000, one), { a: 0, b: 4750 });
  assert.deepEqual(recordRange(v, 15000, two, three), { a: 4750, b: 14750 });
  assert.equal(recordRange(v, 15000, three, one), undefined);
  assert.equal(recordRange(v, 0), undefined);
  two.b = 0;
  assert.deepEqual(recordRange(v, 15000, two), { a: 4750, b: 9750 });
  v.lyricLeadMs = -500;
  assert.deepEqual(recordRange(v, 15000, three), { a: 10500, b: 15000 });
  assert.equal(recordRange(v, 9000, three), undefined);
});
test("waveform uses absolute windows and pads without stretching early stops", () => {
  const pcm = new Float32Array([0, 0, -1, 0.5, 0.25, 0, 0, 0]);
  assert.deepEqual(envelope(pcm, 1000, 2, 8, 4), [1, 0.25, 0, 0]);
  assert.deepEqual(envelope(pcm, 1000, 0, 8, 4), [0, 1, 0.25, 0]);
});
test("microphone WAV is mono 16-bit PCM with correct little-endian clipping and rate", async () => {
  const audio = voiceWav(new Float32Array([-2, -0.5, 0, 0.25, 2]), 48000);
  const bytes = Buffer.from(await audio.arrayBuffer());
  assert.equal(audio.type, "audio/wav");
  assert.equal(bytes.toString("ascii", 8, 12), "WAVE");
  assert.equal(bytes.readUInt16LE(22), 1);
  assert.equal(bytes.readUInt32LE(24), 48000);
  assert.equal(bytes.readUInt32LE(40), 10);
  assert.equal(bytes.length, 54);
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => bytes.readInt16LE(44 + i * 2)),
    [-32768, -16384, 0, 8192, 32767],
  );
});
