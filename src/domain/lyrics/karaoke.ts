import type { Part } from "../reading/reading-parts.ts";
import type { Line } from "../model.ts";

const segmenter = new Intl.Segmenter("ja", { granularity: "grapheme" });
export function glyphs(text: string) {
  return Array.from(segmenter.segment(text), (s) => s.segment);
}
function beats(text: string) {
  return Array.from(text).filter(
    (c) => !/[\s\p{P}ぁぃぅぇぉゃゅょァィゥェォャュョ]/u.test(c),
  ).length;
}

// Positions use UTF-16 offsets in jp, times are relative to the line start.
// Relative timing survives a whole-line shift or copying to another version.
export function timings(parts: Part[], line: Line, duration: number) {
  const weights: number[] = [];
  const indexes = new Map<number, number>();
  let offset = 0;
  for (const part of parts) {
    const chars = glyphs(part.base);
    for (const c of chars) {
      indexes.set(offset, weights.length);
      weights.push(
        part.reading ? beats(part.reading) / chars.length : beats(c),
      );
      offset += c.length;
    }
  }
  indexes.set(offset, weights.length);
  const marks = [{ index: 0, ms: 0 }];
  for (const [at, ms] of line.cues ?? []) {
    const index = indexes.get(at);
    if (index === undefined) continue;
    if (index === 0) marks[0].ms = ms;
    else marks.push({ index, ms });
  }
  const last = marks.at(-1)!;
  const total = weights.reduce((s, n) => s + n, 0);
  const estimate = Math.max(1200, total * 300);
  const limit = line.b
    ? line.b - line.a
    : duration > line.a
      ? duration - line.a
      : Infinity;
  const end = line.b
    ? limit
    : Math.min(
        limit,
        Math.max(
          estimate,
          last.ms + Math.max(1, weights.length - last.index) * 300,
        ),
      );
  if (last.index < weights.length)
    marks.push({ index: weights.length, ms: end });
  const edges: number[] = [];
  for (let j = 1; j < marks.length; j++) {
    const left = marks[j - 1],
      right = marks[j];
    const span = weights
      .slice(left.index, right.index)
      .reduce((s, n) => s + n, 0);
    let used = 0;
    for (let i = left.index; i < right.index; i++) {
      edges[i] = Math.min(
        limit,
        left.ms +
          (right.ms - left.ms) *
            (span
              ? used / span
              : (i - left.index) / (right.index - left.index)),
      );
      used += weights[i];
    }
  }
  edges[weights.length] = Math.min(limit, marks.at(-1)!.ms);
  return edges;
}
