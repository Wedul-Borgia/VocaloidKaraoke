import { cents, hop, type PitchIssue, type PitchTrack } from "./pitch.ts";

// All three tracks must stay on the original 20 ms grid, including short takes.
export function retryWindow(issue: PitchIssue, length: number) {
  const from = Math.max(0, issue.start - 800);
  const to = Math.min(issue.end + 600, Math.floor(length / hop) * hop);
  return {
    from,
    to,
    target: { ...issue, start: issue.start - from, end: issue.end - from },
  };
}
export function slicePitch(
  track: PitchTrack,
  from: number,
  to: number,
): PitchTrack {
  return {
    hz: track.hz.subarray(from / hop, to / hop),
    confidence: track.confidence.subarray(from / hop, to / hop),
  };
}

// Compare the same voiced frames, using absolute errors so opposite signs
// cannot cancel. Do not reward silence, a short take or an octave mismatch.
export function retryChange(
  target: PitchIssue,
  before: PitchTrack,
  after: PitchTrack,
  reference: PitchTrack,
) {
  let count = 0,
    oldError = 0,
    newError = 0,
    far = 0;
  for (let i = target.start / hop; i < target.end / hop; i++) {
    if (
      ![before, after, reference].every(
        (t) => t.hz[i] > 0 && t.confidence[i] >= 0.92,
      )
    )
      continue;
    const ref = reference.hz[i];
    const diff = Math.abs(cents(after.hz[i], ref));
    if (diff > 600) far++;
    oldError += Math.abs(cents(before.hz[i], ref));
    newError += diff;
    count++;
  }
  const overlap = count * hop;
  if (overlap < Math.max(200, 0.6 * (target.end - target.start)))
    return { overlap, warning: "目标内可比人声不足，请跟着参考唱完整段。" };
  if (far > count * 0.25)
    return { overlap, warning: "音高差距过大，请检查音区和起唱时间。" };
  const previous = Math.round(oldError / count),
    current = Math.round(newError / count);
  return { overlap, previous, current, change: previous - current };
}
