import { parseRuby } from "./ruby-format.ts";
import { clock, empty, lrc, time, type Line } from "../model.ts";

export function generate(text: string, start: string, end: string) {
  const rows = text
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!rows.length) throw Error("请先粘贴歌词，每行一句。");
  const a = time(start),
    b = time(end);
  if (!Number.isSafeInteger(b) || b - a < rows.length)
    throw Error("结束时间应晚于起唱时间，并为每句留出时间。");
  const stamp = (i: number) => a + Math.floor(((b - a) * i) / rows.length);
  return rows.map((jp, i) => ({ ...empty(stamp(i)), b: stamp(i + 1), jp }));
}
export function parseTimed(text: string) {
  if (/\[\d{1,5}:[0-5]\d:\d\d\]|^@Ruby\d+\s*=/im.test(text))
    return parseRuby(text);
  const rows = lrc(text);
  // Standalone timestamps clear a line before an instrumental gap.
  const stops = Array.from(
    text.matchAll(/^[ \t]*\[(\d{1,5}:[0-5]?\d(?:\.\d{1,3})?)\][ \t]*\r?$/gm),
    (match) => time(match[1]),
  ).sort((a, b) => a - b);
  let i = 0;
  for (const row of rows) {
    while (i < stops.length && stops[i] <= row.a) i++;
    if (i < stops.length && (!row.b || stops[i] < row.b)) row.b = stops[i];
  }
  return rows;
}
export function shift(rows: Line[], seconds: string) {
  const delta = Math.round(Number(seconds) * 1000);
  if (!Number.isSafeInteger(delta) || Math.abs(delta) > 86400000) return [];
  return rows
    .map((l) => ({ ...l, a: l.a + delta, b: l.b ? l.b + delta : 0 }))
    .filter((l) => l.a >= 0);
}
export function serialize(rows: Line[]) {
  function tag(ms: number) {
    return "[" + clock(ms) + "." + String(ms % 1000).padStart(3, "0") + "]";
  }
  const lines = rows
    .filter((x) => x.jp.trim())
    .map((x, i, lyrics) => {
      let text = x.jp.replace(/[\r\n]/g, " ");
      for (const [at, ms] of [...(x.cues ?? [])].reverse()) {
        text =
          text.slice(0, at) +
          "<" +
          tag(x.a + ms).slice(1, -1) +
          ">" +
          text.slice(at);
      }
      if (x.b && x.b < lyrics[i + 1]?.a) text += "\r\n" + tag(x.b);
      return tag(x.a) + text;
    });
  const last = rows.findLast((x) => x.jp.trim());
  if (last?.b) lines.push(tag(last.b));
  return lines.join("\r\n");
}
export type Match = {
  id: number;
  trackName: string;
  albumName?: string;
  artistName: string;
  duration: number;
  krc?: string;
  translatedRows?: string[];
  yrc?: string;
  translation?: string;
  wordTranslation?: string;
  plainLyrics?: string;
  syncedLyrics?: string;
};
