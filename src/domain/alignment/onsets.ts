// 12 kHz mono PCM from LocalAudio. One analysis frame every 10 ms.
export type Attack = { ms: number; strength: number; rest: number };
export type Features = { attacks: Attack[]; ends: number[]; duration: number };
const N = 256,
  hop = 120;
const hann = Float64Array.from(
  { length: N },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N),
);
const cos = hann.map((_, i) => Math.cos((-2 * Math.PI * i) / N));
const sin = hann.map((_, i) => Math.sin((-2 * Math.PI * i) / N));
const rev = hann.map((_, i) =>
  parseInt(i.toString(2).padStart(8, "0").split("").reverse().join(""), 2),
);

// Radix-2 FFT, reused buffers for the full track.
function transform(re: Float64Array, im: Float64Array) {
  for (let step = 1; step < N; step *= 2) {
    for (let base = 0; base < N; base += 2 * step) {
      for (let k = 0; k < step; k++) {
        const x = base + k,
          y = x + step,
          w = (k * N) / (2 * step);
        const r = re[y] * cos[w] - im[y] * sin[w],
          v = re[y] * sin[w] + im[y] * cos[w];
        re[y] = re[x] - r;
        im[y] = im[x] - v;
        re[x] += r;
        im[x] += v;
      }
    }
  }
}
const unit = (x: number) => Math.max(0, Math.min(1, x));
export function detect(
  samples: Float32Array,
  progress?: (p: number) => void,
): Features {
  const detector = createDetector(samples.length, progress);
  detector.append(samples);
  return detector.finish();
}
export function createDetector(length: number, progress?: (p: number) => void) {
  const frames = Math.ceil(length / hop);
  let samples = new Float32Array(0),
    processed = 0,
    received = 0;
  const re = new Float64Array(N),
    im = new Float64Array(N),
    prev = new Float64Array(N);
  const power = new Float64Array(frames),
    flux = new Float64Array(frames);
  const duration = Math.floor(length / 12);
  let peak = 0;
  function append(chunk: Float32Array) {
    const base = received - samples.length;
    received += chunk.length;
    const next = new Float32Array(samples.length + chunk.length);
    next.set(samples);
    next.set(chunk, samples.length);
    samples = next;
    for (; processed < frames; processed++) {
      const f = processed;
      const at = f * hop - base;
      if (received < length && at + N - 64 > samples.length) break;
      let sum = 0;
      for (let j = 0; j < hop; j++) {
        const v = samples[at + j] || 0;
        sum += v * v;
      }
      peak = Math.max(peak, (power[f] = Math.sqrt(sum / hop)));
      for (let j = 0; j < N; j++)
        re[rev[j]] = hann[j] * (samples[at + j - 64] || 0);
      im.fill(0);
      transform(re, im);
      for (let j = 3; j < 82; j++) {
        const mag = Math.log1p(8 * Math.sqrt(re[j] ** 2 + im[j] ** 2));
        // Downweight low drum hits and bright cymbals relative to vocal midrange.
        flux[f] +=
          Math.max(0, mag - prev[j]) * (j < 5 ? 0.55 : j > 65 ? 0.6 : 1);
        prev[j] = mag;
      }
      if (f % 500 === 0) progress?.(Math.round((f * 90) / frames));
    }
    samples = samples.slice(Math.max(0, processed * hop - 64 - base));
  }
  return {
    append,
    finish(): Features {
      if (received !== length) throw Error("音频不完整");
      const attacks: Attack[] = [],
        ends: number[] = [];
      if (peak < 1e-5) return { attacks, ends, duration };
      const gate = peak * 0.025;
      let silence = 0;
      for (let f = 0; f < frames; f++) {
        if (power[f] < gate) {
          if (++silence === 24 && f >= 24) ends.push((f - 23) * 10);
          continue;
        }
        let sustained = 0,
          before = 0,
          after = 0,
          baseline = 0;
        for (let k = 1; k <= 8; k++) {
          before += power[f - k] || 0;
          after += power[f + k - 1] || 0;
          if (power[f + k - 1] >= gate) sustained++;
        }
        for (let k = 2; k <= 21; k++) baseline += flux[f - k] || 0;
        const rise = unit((after - before) / (after + gate * 4));
        const novelty = unit(
          (flux[f] - (baseline / 20) * 1.6) / ((baseline / 20) * 4 + 4),
        );
        const rest = Math.min(1, silence / 15);
        silence = 0;
        const localPeak =
          flux[f] > (flux[f - 1] ?? 0) && flux[f] >= (flux[f + 1] ?? 0);
        if (
          sustained < 4 ||
          after < before * 0.5 ||
          after < gate * 6 ||
          (!localPeak && rest < 0.2)
        )
          continue;
        const strength = unit(0.42 * rise + 0.36 * novelty + 0.36 * rest);
        if (strength < 0.24) continue;
        const attack = { ms: f * 10, strength, rest };
        const last = attacks.at(-1);
        if (last && attack.ms - last.ms < 80) {
          if (last.strength < strength) attacks[attacks.length - 1] = attack;
        } else attacks.push(attack);
      }
      return { attacks, ends, duration };
    },
  };
}
