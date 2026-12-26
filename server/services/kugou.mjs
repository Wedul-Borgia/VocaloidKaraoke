import { inflateSync } from "node:zlib";

async function get(url, params, signal) {
  const r = await fetch(url + "?" + new URLSearchParams(params), {
    signal,
    redirect: "error",
  });
  if (!r.ok) throw Error("Kugou unavailable");
  return r.json();
}

// KRC1 packs relative word times and optional row-aligned language tracks.
export function decodeKrc(content) {
  const bytes = Buffer.from(content, "base64");
  if (bytes.toString("ascii", 0, 4) !== "krc1")
    throw Error("Unknown KRC format");
  const body = bytes.subarray(4);
  const mask = Buffer.from("404761775e3274475136312dced26e69", "hex");
  for (let i = 0; i < body.length; i++) body[i] ^= mask[i % mask.length];
  const text = inflateSync(body, { maxOutputLength: 2000000 }).toString("utf8");
  const krc = text.split(/\r?\n/).filter((row) => /^\[\d+,\d+\]/.test(row));
  if (!krc.length) throw Error("Empty KRC");
  const meta = text.match(/\[language:([A-Za-z0-9+/=]+)\]/)?.[1];
  let translatedRows;
  if (meta) {
    try {
      const tracks = JSON.parse(
        Buffer.from(meta, "base64").toString("utf8"),
      ).content;
      const track = tracks.find(
        (t) => t.type === 1 && t.language === 0,
      )?.lyricContent;
      // Mismatched tracks can associate a translation with the wrong lyric.
      if (track?.length === krc.length)
        translatedRows = track.map((row) => row.join("").trim());
    } catch {
      /* A damaged optional track should not discard the original. */
    }
  }
  return { krc: krc.join("\n"), translatedRows };
}
async function lyrics(candidate, signal) {
  const params = {
    ver: 1,
    client: "pc",
    id: candidate.id,
    accesskey: candidate.accesskey,
    charset: "utf8",
  };
  async function download(fmt) {
    const data = await get(
      "https://lyrics.kugou.com/download",
      { ...params, fmt },
      signal,
    );
    if (!data.content) throw Error("Empty lyrics");
    return data.content;
  }
  try {
    return decodeKrc(await download("krc"));
  } catch (err) {
    if (signal.aborted) throw err;
    return {
      syncedLyrics: Buffer.from(await download("lrc"), "base64").toString(
        "utf8",
      ),
    };
  }
}
export async function searchKugou(keyword, signal) {
  const result = await get(
    "https://mobiles.kugou.com/api/v3/search/song",
    { keyword, page: 1, pagesize: 6, format: "json" },
    signal,
  );
  if (result.status !== 1 || !Array.isArray(result.data?.info))
    throw Error("Kugou unavailable");
  const songs = result.data.info.slice(0, 6);
  const output = [],
    seen = new Set();
  let next = 0,
    failed = 0;
  async function worker() {
    while (next < songs.length && !signal.aborted) {
      const index = next++,
        s = songs[index];
      try {
        const data = await get(
          "https://lyrics.kugou.com/search",
          {
            ver: 1,
            man: "yes",
            client: "pc",
            keyword: s.filename || keyword,
            hash: s.hash,
            duration: s.duration * 1000,
          },
          signal,
        );
        if (data.status !== 200) throw Error("Kugou lyric search failed");
        const hit = data.candidates?.find(
          (c) =>
            c.accesskey &&
            !seen.has(c.id) &&
            Math.abs(c.duration - s.duration * 1000) < 5000,
        );
        if (!hit) continue;
        seen.add(hit.id);
        const payload = await lyrics(hit, signal);
        output[index] = {
          id: Number(hit.id),
          trackName: hit.song || s.songname,
          artistName: hit.singer || s.singername,
          albumName: s.album_name || s.albumname,
          duration: hit.duration / 1000,
          ...payload,
        };
      } catch {
        failed++;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (!output.length && (failed || signal.aborted))
    throw Error("Kugou lyrics unavailable");
  return output.filter(Boolean);
}
