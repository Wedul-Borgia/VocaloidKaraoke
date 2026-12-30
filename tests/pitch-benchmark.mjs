// Synthetic diagnostic signals only. No audio output or microphone access.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  const url = process.env.TEST_URL || "http://127.0.0.1:5173/";
  // A minimal same-origin test page keeps the site's renderer out of the timings.
  await p.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<title>Pitch benchmark</title>",
    }),
  );
  await p.goto(url);
  const result = await p.evaluate(async () => {
    const worker = new Worker("/pitch-worker.js");
    function analyze(pcm, rate) {
      const frames = Math.floor((pcm.length / rate) * 50);
      const begin = performance.now();
      return new Promise((resolve, reject) => {
        worker.onmessage = (e) =>
          resolve({ ...e.data, ms: performance.now() - begin });
        worker.onerror = (e) => reject(Error(e.message));
        worker.postMessage({ pcm, rate, frames, first: 10 }, [pcm.buffer]);
      });
    }
    let seed = 123;
    function signal(rate, seconds, f, kind) {
      const pcm = new Float32Array(rate * seconds);
      let phase = 0;
      for (let i = 0; i < pcm.length; i++) {
        const time = i / rate;
        phase +=
          (Math.PI *
            2 *
            f *
            (kind === "vibrato"
              ? 1 + 0.025 * Math.sin(2 * Math.PI * 5 * time)
              : 1)) /
          rate;
        const noise =
          (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 2147483648 -
          1;
        pcm[i] =
          kind === "noise"
            ? noise * 0.2
            : kind === "silence"
              ? 0
              : kind === "pure"
                ? 0.3 * Math.sin(phase)
                : kind === "mixed"
                  ? 0.27 * Math.sin(phase) +
                    0.27 * Math.sin(2 * Math.PI * f * 1.57 * time)
                  : (kind === "missing" ? 0 : 0.25 * Math.sin(phase)) +
                    0.19 * Math.sin(phase * 2) +
                    0.12 * Math.sin(phase * 3) +
                    noise * 0.06;
      }
      return pcm;
    }
    const summary = {};
    const frequencies = [
      72, 82.4, 110, 147.4, 196, 220, 331.7, 440, 622, 880, 980,
    ];
    for (const kind of [
      "pure",
      "harmonics",
      "missing",
      "vibrato",
      "silence",
      "noise",
      "mixed",
    ]) {
      const errors = [];
      let count = 0,
        valid = 0;
      for (const rate of [44100, 48000]) {
        for (const f of kind === "silence" || kind === "noise"
          ? [220]
          : frequencies) {
          const { hz } = await analyze(signal(rate, 1, f, kind), rate);
          for (let i = 1; i < hz.length - 1; i++) {
            count++;
            if (!hz[i]) continue;
            valid++;
            const target =
              kind === "vibrato"
                ? f *
                  (1 + 0.025 * Math.sin(2 * Math.PI * 5 * (i * 0.02 + 0.01)))
                : f;
            if (!["noise", "silence", "mixed"].includes(kind))
              errors.push(Math.abs(1200 * Math.log2(hz[i] / target)));
          }
        }
      }
      errors.sort((a, b) => a - b);
      summary[kind] = {
        count,
        valid,
        ...(errors.length
          ? {
              median: +errors[Math.floor(errors.length * 0.5)].toFixed(2),
              p95: +errors[Math.floor(errors.length * 0.95)].toFixed(2),
              over50: errors.filter((e) => e > 50).length,
            }
          : {}),
      };
    }
    const times = [];
    let pulses = 0;
    for (let i = 0; i < 3; i++) {
      const pcm = signal(48000, 60, 220, "vibrato");
      const beat = setInterval(() => pulses++, 16);
      const { ms } = await analyze(pcm, 48000);
      clearInterval(beat);
      times.push(Math.round(ms));
    }
    worker.terminate();
    return { summary, times, pulses };
  });
  console.log(browser.version(), JSON.stringify(result));
  const { pure, harmonics, noise, silence, missing, vibrato } = result.summary;
  for (const r of [pure, harmonics, missing, vibrato]) {
    assert.ok(r.valid >= 0.98 * r.count);
    assert.ok(r.p95 < 10 && r.over50 === 0);
  }
  assert.equal(noise.valid + silence.valid, 0);
} finally {
  await browser.close();
}
