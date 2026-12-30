import { bounds } from "./practice.ts";
import type { Version, Line } from "./types.ts";

export type Range = { a: number; b: number };
export type Mark = { at: number; kind: "节奏" | "发音" };
export type Take = {
  id: string;
  version: string;
  created: number;
  range: Range;
  label: string;
  audio: Blob;
  marks: Mark[];
  shiftMs?: number;
  title?: string;
  note?: string;
  favorite?: boolean;
  best?: boolean;
  origin?: { song: string; version: string; line: string };
};
export function recordRange(
  v: Version,
  duration: number,
  first?: Line,
  last = first,
): Range | undefined {
  if (!first || !last) return duration > 0 ? { a: 0, b: duration } : undefined;
  if (!first.jp.trim() || !last.jp.trim() || last.a < first.a) return;
  const lead = v.lyricLeadMs ?? 0;
  const start = bounds(v.lines, first, lead, duration);
  const end = bounds(v.lines, last, lead, duration);
  if (!start || !end || end.b <= start.a) return;
  return { a: start.a, b: end.b };
}

// Peaks cover equal time windows. Pad a stopped take with silence, never stretch it.
export function envelope(
  pcm: Float32Array,
  rate: number,
  start: number,
  length: number,
  count = 240,
) {
  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.max(
      0,
      Math.floor(((start + (length * i) / count) * rate) / 1000),
    );
    const b = Math.min(
      pcm.length,
      Math.floor(((start + (length * (i + 1)) / count) * rate) / 1000),
    );
    let peak = 0;
    for (let j = a; j < b; j++) peak = Math.max(peak, Math.abs(pcm[j]));
    peaks.push(peak);
  }
  return peaks;
}

// Only microphone samples go into the uncompressed mono WAV.
export function voiceWav(samples: Float32Array, rate: number) {
  const bytes = samples.length * 2;
  const data = new ArrayBuffer(44 + bytes);
  const view = new DataView(data);
  function tag(i: number, text: string) {
    for (const c of text) view.setUint8(i++, c.charCodeAt(0));
  }
  tag(0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  tag(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, bytes, true);
  for (let i = 0; i < samples.length; i++)
    view.setInt16(
      44 + i * 2,
      Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32768))),
      true,
    );
  return new Blob([data], { type: "audio/wav" });
}
