import { searchKugou } from "./kugou.mjs";
// Local, fixed-host adapter. No user cookies, authentication or arbitrary URL forwarding.
async function request(path, params, signal) {
  const url = new URL(path, "https://music.163.com");
  url.search = new URLSearchParams(params).toString();
  const r = await fetch(url, { signal, redirect: "error" });
  if (!r.ok) throw Error("Music service unavailable");
  const data = await r.json();
  if (data.code !== 200) throw Error("Music service rejected request");
  return data;
}
async function search(q, signal) {
  const result = await request(
    "/api/search/get/web",
    { s: q, type: 1, limit: 6, offset: 0 },
    signal,
  );
  const songs = (result.result?.songs ?? [])
    .filter((s) => Number.isSafeInteger(s.id))
    .slice(0, 6);
  const order = new Map(songs.map((s, i) => [s.id, i]));
  const rows = [];
  let failed = 0;
  async function worker() {
    while (songs.length && !signal.aborted) {
      const s = songs.shift();
      try {
        const data = await request(
          "/api/song/lyric/v1",
          { id: s.id, lv: -1, yv: -1, tv: -1, ytv: -1 },
          signal,
        );
        if (!data.yrc?.lyric && !data.lrc?.lyric) continue;
        rows.push({
          id: s.id,
          trackName: s.name,
          albumName: s.album?.name,
          artistName: s.artists?.map((a) => a.name).join(" / ") || "",
          duration: s.duration / 1000,
          yrc: data.yrc?.lyric,
          syncedLyrics: data.lrc?.lyric,
          translation: data.tlyric?.lyric,
          wordTranslation: data.ytlrc?.lyric,
        });
      } catch {
        failed++;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (!rows.length && (failed || signal.aborted))
    throw Error("Lyrics unavailable");
  return rows.sort((a, b) => order.get(a.id) - order.get(b.id));
}
export function install(server) {
  for (const [provider, lookup] of [
    ["netease", search],
    ["kugou", searchKugou],
  ])
    server.middlewares.use("/api/lyrics/" + provider, async (req, res) => {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      const q = new URL(req.url, "http://localhost").searchParams
        .get("q")
        ?.trim();
      if (
        req.method !== "GET" ||
        !q ||
        q.length > 120 ||
        !/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(req.headers.host) ||
        req.headers["sec-fetch-site"] === "cross-site"
      ) {
        res.statusCode = 400;
        res.end("{}");
        return;
      }
      const stop = new AbortController();
      res.on("close", () => stop.abort());
      try {
        const rows = await lookup(
          q,
          AbortSignal.any([stop.signal, AbortSignal.timeout(11500)]),
        );
        res.end(JSON.stringify(rows));
      } catch {
        res.statusCode = 502;
        res.end("{}");
      }
    });
}
