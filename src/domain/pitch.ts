// Track time is relative to the beginning of the take, in milliseconds.
export const hop = 20;
export type PitchTrack = { hz: Float32Array; confidence: Float32Array };
export const cents = (f: number, reference: number) =>
  1200 * Math.log2(f / reference);
export const centre = (index: number) => (index + 0.5) * hop;

// Drop isolated detections and octave spikes, but preserve gaps and note changes.
export function cleanPitch({ hz, confidence }: PitchTrack): PitchTrack {
  return { hz: filterPitch(hz), confidence };
}

export function filterPitch(hz: Float32Array) {
  const filtered = hz.slice();
  for (let i = 0; i < hz.length; i++) {
    const f = hz[i];
    if (!f) continue;
    const near = (j: number) => hz[j] > 0 && Math.abs(cents(hz[j], f)) < 150;
    if (!near(i - 1) && !near(i + 1)) filtered[i] = 0;
  }
  return filtered;
}

export function pitchStats(track: PitchTrack) {
  const { hz } = track;
  let first = -1,
    count = 0,
    reliable = 0,
    lo = Infinity,
    hi = 0,
    longest = 0;
  // Two monotone queues delimit the longest run within a 70-cent band.
  const lows: number[] = [],
    highs: number[] = [];
  let start = 0,
    l = 0,
    h = 0;
  for (let i = 0; i < hz.length; i++) {
    const f = hz[i];
    if (!f) {
      start = i + 1;
      lows.length = highs.length = l = h = 0;
      continue;
    }
    if (first < 0) first = centre(i);
    count++;
    if (track.confidence[i] >= 0.92) reliable++;
    lo = Math.min(lo, f);
    hi = Math.max(hi, f);
    while (lows.length > l && hz[lows.at(-1)!] >= f) lows.pop();
    while (highs.length > h && hz[highs.at(-1)!] <= f) highs.pop();
    lows.push(i);
    highs.push(i);
    while (cents(hz[highs[h]], hz[lows[l]]) > 70) {
      if (lows[l] === start) l++;
      if (highs[h] === start) h++;
      start++;
    }
    longest = Math.max(longest, (i - start + 1) * hop);
  }
  return {
    lo,
    hi,
    first,
    voiced: count * hop,
    longest,
    reliable: reliable * hop,
  };
}

export type PitchIssue = { start: number; end: number; mean: number };
export function comparePitch(voice: PitchTrack, ref: PitchTrack) {
  const issues: PitchIssue[] = [];
  let low = 0, high = 0, near = 0, absolute = 0;
  let frames = 0,
    far = 0,
    start = -1,
    sum = 0;
  function end(i: number) {
    if (start >= 0 && (i - start) * hop >= 240)
      issues.push({
        start: start * hop,
        end: i * hop,
        mean: Math.round(sum / (i - start)),
      });
    start = -1;
    sum = 0;
  }
  const n = Math.min(voice.hz.length, ref.hz.length);
  for (let i = 0; i < n; i++) {
    const a = voice.hz[i],
      b = ref.hz[i];
    if (!a || !b || voice.confidence[i] < 0.92 || ref.confidence[i] < 0.92) {
      end(i);
      continue;
    }
    frames++;
    const d = cents(a, b);
    absolute += Math.abs(d);
    if (Math.abs(d) > 600) far++;
    else if (Math.abs(d) < 50) near++;
    else if (d < 0) low++;
    else high++;
    if (Math.abs(d) < 50 || Math.abs(d) > 600) {
      end(i);
      continue;
    }
    if (start >= 0 && Math.sign(d) !== Math.sign(sum)) end(i);
    if (start < 0) start = i;
    sum += d;
  }
  end(n);
  const overlap = frames * hop;
  const warning =
    overlap < 400
      ? "可对照的清晰人声不足 0.4 秒，请检查参考范围。"
      : far > frames * 0.25
        ? "音高差距较大，请检查调号、时间对齐和参考人声。"
        : "";
  return {
    overlap,
    distribution: warning ? undefined : {
      low: low * hop, high: high * hop, near: near * hop, far: far * hop,
      meanAbsolute: Math.round(absolute / frames),
    },
    warning,
    issues: warning
      ? []
      : issues.sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, 3),
  };
}

const names = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
export const semitone = (hz: number) => 69 + 12 * Math.log2(hz / 440);
export function note(pitch: number) {
  const key = Math.round(pitch);
  return names[((key % 12) + 12) % 12] + (Math.floor(key / 12) - 1);
}
export function nearestCents(hz: number) {
  const n = semitone(hz);
  return Math.round((n - Math.round(n)) * 100);
}

// Quantiles suppress isolated extremes. Keep the original frame for replay.
export function vocalProfile(track: PitchTrack) {
  const frames: number[] = [];
  const { hz, confidence } = track;
  for (let i = 0; i < hz.length; i++) {
    if (hz[i] > 0 && Number.isFinite(hz[i]) && confidence[i] >= 0.92) frames.push(i);
  }
  if (frames.length * hop < 400) return;
  frames.sort((a,b) => hz[a] - hz[b]);
  function point(q: number) {
    const i = frames[Math.round((frames.length - 1) * q)];
    return { at: centre(i), label: note(semitone(hz[i])), hz: hz[i] };
  }
  const low = point(0.05), high = point(0.95);
  return {
    low, high, middle: point(0.5),
    span: Math.round(cents(high.hz, low.hz) / 10) / 10,
    duration: frames.length * hop,
  };
}
