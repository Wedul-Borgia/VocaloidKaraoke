import type { Match } from "../domain/lyrics/lyrics.ts";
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
export async function platformLyrics(
  provider: "netease" | "kugou",
  q: string,
  signal: AbortSignal,
): Promise<Match[]> {
  const r = await fetch(
    "/api/lyrics/" + provider + "?" + new URLSearchParams({ q }),
    {
      signal,
      credentials: "omit",
    },
  );
  if (!r.ok) throw Error("歌词服务暂不可用");
  return r.json();
}
