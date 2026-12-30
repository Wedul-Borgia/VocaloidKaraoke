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
    if (Math.abs(d) > 600) far++;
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
    warning,
    issues: warning
      ? []
      : issues.sort((a, b) => b.end - b.start - (a.end - a.start)).slice(0, 3),
  };
}
