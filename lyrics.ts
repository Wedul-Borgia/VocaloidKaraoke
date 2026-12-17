import { clock, empty, lrc, time, type Line } from "./model.ts";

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
  const rows = lrc(text);
  const end = text.trimEnd().match(/\[(\d{1,5}:[0-5]?\d(?:\.\d{1,3})?)\]\s*$/);
  const last = rows.at(-1);
  if (last && end && time(end[1]) > last.a) last.b = time(end[1]);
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
    .map((x) => {
      let text = x.jp.replace(/[\r\n]/g, " ");
      for (const [at, ms] of [...(x.cues ?? [])].reverse()) {
        text =
          text.slice(0, at) +
          "<" +
          tag(x.a + ms).slice(1, -1) +
          ">" +
          text.slice(at);
      }
      return tag(x.a) + text;
    });
  const last = rows.findLast((x) => x.jp.trim());
  if (last?.b) lines.push(tag(last.b));
  return lines.join("\r\n");
}
export function download(name: string, rows: Line[]) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([serialize(rows)], { type: "text/plain;charset=utf-8" }),
  );
  a.download = name.replace(/[\\/:*?"<>|]/g, "_") + ".lrc";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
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
export async function searchLyrics(
  q: string,
  signal: AbortSignal,
): Promise<Match[]> {
  const response = await fetch(
    "https://lrclib.net/api/search?" + new URLSearchParams({ q: q.trim() }),
    { signal, credentials: "omit", referrerPolicy: "no-referrer" },
  );
  if (response.status === 429) throw Error("搜索过于频繁，请稍后重试。");
  if (!response.ok) throw Error("暂时无法搜索，请稍后重试或粘贴歌词。");
  const data: Match[] = await response.json();
  return data
    .filter(
      (x) =>
        x &&
        ((typeof x.syncedLyrics === "string" && x.syncedLyrics.trim()) ||
          (typeof x.plainLyrics === "string" && x.plainLyrics.trim())),
    )
    .sort((a, b) => Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics));
}
