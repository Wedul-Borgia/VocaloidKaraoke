import type { Line } from "./model.ts";

export type Segment = { a: number; b: number; advance?: () => number | null };

// Search the latest eligible start, including simultaneous and overlapping cues.
export function lyricAtTime(lines: Line[]) {
  const sorted = lines.every((line, i) => !i || lines[i - 1].a <= line.a);
  const ends: number[] = [];
  for (const l of lines)
    ends.push(Math.max(ends.at(-1) ?? -Infinity, l.b || Infinity));
  return (time: number) => {
    if (!sorted)
      return lines.findLast((l) => l.a <= time && (!l.b || l.b > time));
    let lo = 0,
      hi = lines.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (lines[mid].a <= time) lo = mid + 1;
      else hi = mid;
    }
    for (let i = lo - 1; i >= 0 && ends[i] > time; i--) {
      const l = lines[i];
      if (!l.b || l.b > time) return l;
    }
    return undefined;
  };
}

// Time points without lyrics must not cut a sung line short.
export function bounds(
  lines: Line[],
  line: Line,
  offset: number,
  duration: number,
) {
  const a = Math.max(0, line.a - offset);
  const end = line.b || lines.find((l) => l.jp.trim() && l.a > line.a)?.a;
  const b = end ? Math.min(end - offset, duration || Infinity) : duration;
  return b > a ? { a, b } : undefined;
}
