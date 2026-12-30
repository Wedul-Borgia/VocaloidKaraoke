import type { Take } from "./recording.ts";
import type { Version } from "./types.ts";
import { cents, hop, type PitchTrack } from "./pitch.ts";

export function sameRange(a: Take, b: Take) {
  return (
    a.version === b.version &&
    a.range.a === b.range.a &&
    a.range.b === b.range.b
  );
}

export function clipLines(t: Take, v?: Version) {
  if (!v) return [];
  const lead = v.lyricLeadMs ?? 0;
  return v.lines.filter(
    (l, i) =>
      l.jp.trim() &&
      l.a < t.range.b + lead &&
      (l.b || v.lines[i + 1]?.a || Infinity) > t.range.a + lead,
  );
}
export function takeInfo(t: Take, song: string, v: Version): Take {
  return {
    ...t,
    origin: { song, version: v.label, line: clipLines(t, v)[0]?.jp ?? "" },
  };
}
export function archiveDay(date: number) {
  const d = new Date(date);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}

export function bytes(n: number) {
  return n >= 1048576
    ? (n / 1048576).toFixed(1) + " MB"
    : Math.ceil(n / 1024) + " KB";
}

// Every point uses exactly the same voiced instants against the same guide.
// Avoid treating muted sections and premature stops as pitch improvements.
export function pitchHistory(tracks: PitchTrack[], guide: PitchTrack) {
  if (tracks.length < 2) return { warning: "至少需要两份同段录音。" };
  const n = Math.min(guide.hz.length, ...tracks.map((t) => t.hz.length));
  const totals = tracks.map(() => 0),
    far = tracks.map(() => 0);
  let frames = 0;
  for (let i = 0; i < n; i++) {
    if (
      !guide.hz[i] ||
      guide.confidence[i] < 0.92 ||
      tracks.some((t) => !t.hz[i] || t.confidence[i] < 0.92)
    )
      continue;
    frames++;
    for (let j = 0; j < tracks.length; j++) {
      const d = Math.abs(cents(tracks[j].hz[i], guide.hz[i]));
      totals[j] += d;
      if (d > 600) far[j]++;
    }
  }
  const overlap = frames * hop;
  if (overlap < 400)
    return { warning: "共同清晰人声不足 0.4 秒，请检查参考和录音范围。" };
  if (far.some((count) => count > frames * 0.25))
    return { warning: "音区差距过大，请核对调号、唱法和时间对齐。" };
  return { overlap, errors: totals.map((x) => Math.round(x / frames)) };
}
