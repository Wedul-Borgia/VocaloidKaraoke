import type { Line } from "./model.ts";

export type Segment = { a: number; b: number; advance?: () => number | null };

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
