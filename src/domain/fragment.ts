import type { Line, Token } from "./types.ts";
import { blocks } from "./reading/ruby.ts";
import { tracks } from "./lyrics/timeline.ts";
import { bounds } from "./practice.ts";

export type Span = { from: number; to: number };
export type Interval = { a: number; b: number };

// Keep the same graphemes, ruby weights, UTF-16 cue offsets and media clock as karaoke.
export function fragmentTrack(
  lines: Line[],
  line: Line,
  tokens: Token[],
  lead: number,
  duration: number,
) {
  const whole = bounds(lines, line, lead, duration);
  if (!whole) return;
  const { chars, edges, offsets } = tracks(
    line,
    blocks(line, tokens),
    whole.b + lead,
  );
  if (!chars.length) return;
  const points = new Set((line.cues ?? []).map(([offset]) => offset));
  points.add(0);
  if (line.b) points.add(line.jp.length);
  const times = edges.map((ms) =>
    Math.max(whole.a, Math.min(whole.b, ms - lead)),
  );
  return {
    whole,
    lead,
    chars: chars.map((c) => c.label),
    times,
    exact: offsets.map((n) => points.has(n)),
  };
}

export function fragmentRange(
  track: NonNullable<ReturnType<typeof fragmentTrack>>,
  span: Span,
) {
  const start = Math.min(span.from, span.to),
    end = Math.max(span.from, span.to) + 1;
  const a = track.times[start],
    b = track.times[end];
  return { a, b, estimated: !track.exact[start] || !track.exact[end] };
}
export function nudge(
  range: Interval,
  field: keyof Interval,
  delta: number,
  whole: Interval,
) {
  const proposed = {
    ...range,
    [field]: Math.max(whole.a, Math.min(whole.b, range[field] + delta)),
  };
  return proposed.b - proposed.a >= Math.min(80, whole.b - whole.a)
    ? proposed
    : range;
}
