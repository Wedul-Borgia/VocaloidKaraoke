import type { Line, Token } from "../../domain/types.ts";
import { blocks } from "../../domain/reading/ruby.ts";
import { tracks, type Clip } from "../../domain/lyrics/timeline.ts";

// Share the caption clock, including manually aligned kana inside a ruby block.
export function vocalLine(line: Line, tokens: Token[], duration: number) {
  const timed = tracks(line, blocks(line, tokens), duration);
  const voiced = new Set(timed.sounds.map((s) => s.point.block));
  const units: Clip[] = [...timed.sounds];
  let i = 0;
  for (const c of timed.chars) {
    const offset = timed.offsets[c.point.i];
    while (i + 1 < timed.parts.length && timed.parts[i].end <= offset) i++;
    if (!voiced.has(timed.parts[i]?.start)) units.push(c);
  }
  units.sort((a, b) => a.start - b.start);
  // Two mora per pulse is a visual approximation, not measured song BPM.
  const spans = units
    .map((c) => c.end - c.start)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  const pulse = Math.min(
    760,
    Math.max(350, (spans[Math.floor(spans.length / 2)] ?? 250) * 2),
  );
  return { units, pulse, start: line.a, end: timed.end };
}
type Phrase = ReturnType<typeof vocalLine>;
export type Rest = { previousEnd?: number; nextStart?: number };
export type VocalFrame = {
  phase: "idle" | "intro" | "sing" | "gap" | "interlude";
  mouth: number;
  sway: number;
  nod: number;
};
const idle: VocalFrame = { phase: "idle", mouth: 0, sway: 0, nod: 0 };
export type MediaSample = {
  position: number;
  playing: boolean;
  stamp: number;
  rate: number;
};
export function interpolate(sample: MediaSample, now: number) {
  const delta = Math.max(0, now - sample.stamp);
  // The player publishes every 80–100 ms. Do not free-run through buffering.
  if (!sample.playing || delta > 300) return null;
  return sample.position + Math.min(120, delta) * sample.rate;
}
function opening(clip: Clip, ms: number) {
  const text = clip.label;
  if (!/[\p{L}\p{N}ー]/u.test(text) || /^[んンっッ]$/u.test(text)) return 0;
  const width = clip.end - clip.start;
  const volume =
    /[いうきくしすちつにぬひふみむりるイウキクシスチツニヌヒフミムリル]$/u.test(
      text,
    )
      ? 0.53
      : 0.86;
  // Short consonant closure, fast attack and a held vowel on sustained notes.
  const start = ms - clip.start,
    end = clip.end - ms;
  const envelope = Math.min(
    1,
    start / Math.min(72, width * 0.36),
    end / Math.min(95, width * 0.32),
  );
  return (
    volume * envelope * (0.91 + 0.09 * Math.sin((2 * Math.PI * start) / 330))
  );
}
export function vocalFrame(
  ms: number | null,
  phrase: Phrase | undefined,
  rest: Rest,
): VocalFrame {
  if (ms === null) return idle;
  if (phrase && ms >= phrase.start && ms < phrase.end) {
    const clip = phrase.units.find((c) => ms >= c.start && ms < c.end);
    const beat = ((ms - phrase.start) / phrase.pulse) * Math.PI;
    return {
      phase: "sing",
      mouth: clip ? opening(clip, ms) : 0,
      sway: Math.sin(beat),
      nod: Math.sin(beat * 2),
    };
  }
  const { previousEnd, nextStart } = rest;
  if (nextStart === undefined || ms >= nextStart) return idle;
  const remaining = nextStart - ms;
  const intro = previousEnd === undefined;
  const interlude =
    !intro && nextStart - previousEnd >= 3000 && remaining > 750;
  if (!intro && !interlude && remaining > 750) return idle;
  const beat = (remaining / 520) * Math.PI;
  return {
    phase: intro ? "intro" : interlude ? "interlude" : "gap",
    mouth: 0,
    sway: interlude ? Math.sin(beat) * 1.35 : 0,
    nod: remaining <= 3000 || interlude ? Math.sin(beat * 2) : 0,
  };
}
