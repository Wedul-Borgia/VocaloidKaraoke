import { source, states } from "./model.ts";
import type { Line, Song, Version } from "./types.ts";

export const collections = ["全部歌曲", "待复习", "缺歌词", "多版本"] as const;
export type Collection = (typeof collections)[number];

export function practiceSummary(v: Version) {
  let total = 0,
    rated = 0,
    pending = 0;
  let review: Line | undefined;
  for (const l of v.lines) {
    if (l.jp.trim()) {
      total++;
      if (l.grade) rated++;
    }
    if (l.grade && l.grade !== "已唱顺") {
      pending++;
      if (!review || l.date > review.date) review = l;
    }
  }
  return { v, total, rated, pending, review };
}
export type Summary = ReturnType<typeof practiceSummary>;

const titleOrder = new Intl.Collator("ja", { numeric: true });
function normalize(text: string) {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶヽヾ]/g, (c) =>
      String.fromCharCode(c.charCodeAt(0) - 0x60),
    );
}
export function catalog(songs: Song[]) {
  return songs.map((s) => ({
    s,
    keywords: normalize([s.name, s.alias, s.author, s.singer].join(" ")),
    versions: s.versions
      .map((v) => ({
        ...practiceSummary(v),
        keywords: normalize(
          [
            v.label,
            source(v.key),
            v.key !== "demo" &&
            !v.key.startsWith("local:") &&
            !v.key.startsWith("yt:")
              ? "B站 bilibili"
              : "",
          ].join(" "),
        ),
      }))
      .sort((a, b) => b.v.visited - a.v.visited),
  }));
}

export type SongChoice = { s: Song; selected: Summary };
export function findSongs(
  entries: ReturnType<typeof catalog>,
  query: string,
  filter: string,
  collection: Collection,
  order: string,
) {
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const results: SongChoice[] = [];
  const counts = { 全部歌曲: 0, 待复习: 0, 缺歌词: 0, 多版本: 0 };
  for (const { s, keywords, versions } of entries) {
    if (
      filter &&
      !(filter === "会唱" ? states.indexOf(s.state) > 1 : s.state === filter)
    )
      continue;
    const extra = terms.length
      ? terms.filter((t) => !keywords.includes(t))
      : terms;
    const matches = extra.length
      ? versions.filter((item) => extra.every((t) => item.keywords.includes(t)))
      : versions;
    if (!matches.length) continue;
    const targets = {
      全部歌曲: matches[0],
      待复习: matches.find((item) => item.pending),
      缺歌词: matches.find((item) => !item.total),
      多版本: versions.length > 1 ? matches[0] : undefined,
    };
    for (const name of collections) if (targets[name]) counts[name]++;
    const selected = targets[collection];
    if (selected) results.push({ s, selected });
  }
  if (order === "歌名排序")
    results.sort((a, b) => titleOrder.compare(a.s.name, b.s.name));
  return { results, counts };
}

// Use the lyric clock when offering an exact reading entry from playback history.
export function readingLine(v: Version) {
  const at = v.pos + (v.lyricLeadMs ?? 0);
  const lyrics = v.lines.filter((l) => l.jp.trim());
  return (
    lyrics.findLast((l) => l.a <= at && (!l.b || at < l.b)) ??
    lyrics.find((l) => l.a >= at) ??
    lyrics.at(-1)
  );
}
