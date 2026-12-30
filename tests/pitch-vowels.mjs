// Local research check with OPENGLOT Repository IV (Alku et al., 2018).
// Set OPENGLOT_IV to the folder of paired WAV files. No recording is bundled.
import { chromium } from "playwright-core";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = process.env.OPENGLOT_IV;
if (!dir) throw Error("请设置 OPENGLOT_IV 为 Repository IV 的 WAV 文件目录。");
const rate = 44100;
function read(file) {
  const b = readFileSync(join(dir, file));
  assert.equal(b.readUInt16LE(20), 1);
  assert.equal(b.readUInt16LE(22), 1);
  assert.equal(b.readUInt32LE(24), rate);
  assert.equal(b.readUInt16LE(34), 16);
  const offset = b.indexOf("data");
  return Array.from(
    { length: b.readUInt32LE(offset + 4) / 2 },
    (_, i) => b.readInt16LE(offset + 8 + 2 * i) / 32768,
  );
}
// Independent reference estimate from the simultaneous electroglottogram.
// First strong peak of mean-centred normalised autocorrelation (no YIN).
// This is a proxy, not a manually verified ground truth annotation.
function eggHz(samples, ms) {
  const centre = Math.round((ms * rate) / 1000);
  const span = Math.round(0.04 * rate);
  const corr = [0];
  for (let lag = 1; lag <= Math.ceil(rate / 70) + 1; lag++) {
    const a = centre - Math.floor((span + lag) / 2);
    if (a < 0 || a + span + lag > samples.length) return 0;
    let u = 0,
      v = 0,
      xx = 0,
      xy = 0,
      yy = 0;
    for (let i = a; i < a + span; i++) {
      const x = samples[i],
        y = samples[i + lag];
      u += x;
      v += y;
      xx += x * x;
      xy += x * y;
      yy += y * y;
    }
    corr[lag] =
      (xy - (u * v) / span) /
        Math.sqrt((xx - (u * u) / span) * (yy - (v * v) / span)) || 0;
  }
  const threshold = Math.max(0.8, Math.max(...corr.slice(44)) * 0.92);
  for (let i = 44; i < corr.length - 1; i++) {
    const a = corr[i - 1],
      b = corr[i],
      c = corr[i + 1];
    if (b >= threshold && b > a && b >= c)
      return rate / (i + (0.5 * (a - c)) / (a + c - 2 * b));
  }
  return 0;
}
const files = readdirSync(dir).filter((f) =>
  /^[MF]\d+_(breathy|normal)_(low|medium|high)_mic\.wav$/.test(f),
);
assert.equal(files.length, 60);
const data = files.map((file) => {
  const egg = read(file.replace("_mic.", "_EGG."));
  return {
    kind: file.split("_")[1],
    band: file.split("_")[2],
    mic: read(file),
    refs: Array.from({ length: 8 }, (_, i) => eggHz(egg, i * 20 + 30)),
  };
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  await p.route("**/*", (r) => r.abort());
  const results = await p.evaluate(
    async ({ data, code, rate }) => {
      const url = URL.createObjectURL(
        new Blob([code], { type: "text/javascript" }),
      );
      const worker = new Worker(url);
      const rows = [];
      for (const { kind, band, mic, refs } of data) {
        const out = await new Promise((res, rej) => {
          worker.onmessage = (e) => res(e.data);
          worker.onerror = (e) => rej(Error(e.message));
          worker.postMessage({
            pcm: Float32Array.from(mic),
            rate,
            frames: 8,
            first: 30,
          });
        });
        refs.forEach((ref, i) =>
          rows.push({
            kind,
            band,
            ref,
            hz: out.hz[i],
            confidence: out.confidence[i],
          }),
        );
      }
      worker.terminate();
      URL.revokeObjectURL(url);
      return rows;
    },
    { data, code: readFileSync("public/pitch-worker.js", "utf8"), rate },
  );
  for (const group of ["all", "normal", "breathy", "low", "medium", "high"]) {
    const frames = results.filter(
      (x) => group === "all" || x.kind === group || x.band === group,
    );
    const refs = frames.filter((x) => x.ref > 0);
    const errors = refs
      .filter((x) => x.hz > 0 && x.confidence >= 0.92)
      .map((x) => Math.abs(1200 * Math.log2(x.hz / x.ref)))
      .sort((a, b) => a - b);
    const percentile = (p) =>
      Number(errors[Math.floor(errors.length * p)]?.toFixed(2));
    console.log(
      group,
      JSON.stringify({
        frames: frames.length,
        reference: refs.length,
        compared: errors.length,
        median: percentile(0.5),
        p95: percentile(0.95),
        over50: errors.filter((x) => x > 50).length,
      }),
    );
  }
} finally {
  await browser.close();
}
