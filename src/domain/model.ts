import type { Song, Line, Entry } from "./types.ts";
export type { Song, Version, Line, Entry } from "./types.ts";
import { validAnalysis } from "./reading/analysis.ts";
import { validRuby } from "./reading/ruby.ts";
export const states = ["想学", "练习中", "能跟唱", "能独唱"];
export const grades = ["还会卡", "能跟唱", "已唱顺"];
export const uid = () => crypto.randomUUID();
// Older backups can still contain ratings for lines whose mark was cleared.
export function isRating(entry: Entry) {
  return !entry.ref && !!entry.line && grades.includes(entry.title);
}
export function journalEntries(song: Song) {
  const unmarked = new Map(
    song.versions.map((v) => [
      v.key,
      new Set(v.lines.filter((l) => !l.grade).map((l) => l.id)),
    ]),
  );
  return song.history.filter(
    (e) => !isRating(e) || !unmarked.get(e.key)?.has(e.line),
  );
}
export const empty = (a = 0): Line => ({
  id: uid(),
  a,
  b: 0,
  jp: "",
  kana: "",
  zh: "",
  note: "",
  grammar: "",
  word: false,
  grade: "",
  date: 0,
});
export function sample(): Song {
  const lines = [
    [
      "駅の時計が鳴る",
      "えきのとけいがなる",
      "车站的钟响了",
      "時計（とけい）是钟表。が 标记发声的主体。",
    ],
    [
      "夕焼けを追いかけて",
      "ゆうやけをおいかけて",
      "追着晚霞",
      "夕焼け 是晚霞。追いかける 的て形连接下一句。注意「ゆう」的长音。",
    ],
    [
      "次の街へ行こう",
      "つぎのまちへいこう",
      "去下一座城吧",
      "行こう 是 行く 的意向形，在这里表示邀请。",
    ],
  ].map(([jp, kana, zh, grammar], i) => ({
    ...empty(i * 5000),
    id: "demo" + i,
    b: (i + 1) * 5000,
    jp,
    kana,
    zh,
    grammar,
  }));
  return {
    id: "demo",
    name: "夕暮れの駅",
    alias: "黄昏的车站",
    author: "うたノート",
    singer: "示例曲",
    state: states[0],
    history: [],
    versions: [
      { key: "demo", url: "", label: "合成伴奏", pos: 0, visited: 0, lines },
    ],
  };
}
export function videoKey(raw: string) {
  const u = new URL(raw),
    h = u.hostname.replace(/^(www|m|music)\./, "");
  if (!["https:", "http:"].includes(u.protocol)) throw Error("链接格式错误");
  if (h === "bilibili.com") {
    const id = u.pathname.match(/^\/video\/(BV\w{10}|av\d+)(?:\/|$)/)?.[1];
    const p = u.searchParams.get("p") || "1";
    if (id && /^[1-9]\d{0,4}$/.test(p)) return id + ":" + p;
  }
  const id =
    h === "youtu.be"
      ? u.pathname.split("/")[1]
      : h === "youtube.com"
        ? u.pathname === "/watch"
          ? u.searchParams.get("v")
          : u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]
        : "";
  if (id && /^[\w-]{11}$/.test(id)) return "yt:" + id;
  throw Error("请使用完整视频网址");
}
export function source(k: string) {
  if (k.startsWith("local:")) return k.startsWith("local:video:") ? "本地视频" : "本地音频";
  return k === "demo"
    ? "本地示例"
    : k.startsWith("yt:")
      ? "YouTube"
      : "哔哩哔哩 P" + k.split(":")[1];
}
export function bilibili(key: string, t: number) {
  const [id, p] = key.split(":");
  return (
    "https://player.bilibili.com/player.html?" +
    (id.startsWith("BV") ? "bvid=" + id : "aid=" + id.slice(2)) +
    "&page=" +
    p +
    "&p=" +
    p +
    "&autoplay=1&muted=0&t=" +
    Math.floor(t / 1000)
  );
}
export function clock(ms: number, precise = false) {
  const n = Math.floor(ms / 1000),
    pad = (x: number) => String(x).padStart(2, "0");
  return (
    pad(Math.floor(n / 60)) +
    ":" +
    pad(n % 60) +
    (precise && ms % 1000
      ? "." + String(Math.floor(ms % 1000)).padStart(3, "0")
      : "")
  );
}
export function time(raw: string) {
  const m = raw
    .trim()
    .match(/^(?:(\d{1,5}):([0-5]?\d)|(\d+))(?:[.](\d{1,3}))?$/);
  if (!m) throw Error("时间请填 分:秒 或秒数");
  return (
    (Number(m[1] || 0) * 60 + Number(m[2] || m[3])) * 1000 +
    Number((m[4] || "").padEnd(3, "0"))
  );
}
export function lrc(s: string) {
  const lines = s
    .split(/\r?\n/)
    .flatMap((row) => {
      const stamps = [...row.matchAll(/\[(\d{1,5}:[0-5]?\d(?:\.\d{1,3})?)\]/g)];
      if (!stamps.length) return [];
      const body = row.replace(/\[[^\]]*\]/g, "").trim();
      const start = time(stamps[0][1]);
      const cues: [number, number][] = [];
      let removed = 0;
      const raw = body.replace(
        /<(\d{1,5}:[0-5]?\d(?:\.\d{1,3})?)>/g,
        (tag, stamp, index) => {
          const ms = time(stamp) - start;
          const at = index - removed;
          removed += tag.length;
          const prev = cues.at(-1);
          if (ms >= 0 && (!prev || ms >= prev[1])) {
            if (prev && prev[0] === at) prev[1] = ms;
            else cues.push([at, ms]);
          }
          return "";
        },
      );
      const jp = raw.trim();
      const leading = raw.length - raw.trimStart().length;
      const adjusted = cues
        .map(([at, ms]): [number, number] => [
          Math.max(0, Math.min(jp.length, at - leading)),
          ms,
        ])
        .filter(([at], i, a) => a[i + 1]?.[0] !== at);
      return jp
        ? stamps.map((m) => ({
            ...empty(time(m[1])),
            jp,
            ...(adjusted.length ? { cues: adjusted } : {}),
          }))
        : [];
    })
    .sort((x, y) => x.a - y.a);
  lines.forEach((l, i) => {
    l.b = lines[i + 1]?.a || 0;
  });
  return lines.filter((l) => !l.b || l.b > l.a);
}
export function validate(data: { version: number; songs: Song[] }) {
  const keys = new Set<string>(),
    ids = new Set<string>();
  const str = (...args: unknown[]) => args.every((v) => typeof v === "string");
  const num = (...args: number[]) =>
    args.every((v) => Number.isSafeInteger(v) && v >= 0);
  if (data.version !== 1 || !Array.isArray(data.songs)) throw Error();
  for (const s of data.songs) {
    if (
      (s.cover !== undefined &&
        (typeof s.cover !== "string" ||
          s.cover.length > 300000 ||
          !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s.cover))) ||
      !str(s.name, s.alias, s.author, s.singer, s.id) ||
      !states.includes(s.state) ||
      !s.id ||
      ids.has(s.id) ||
      !Array.isArray(s.versions) ||
      !s.versions.length ||
      !Array.isArray(s.history)
    )
      throw Error();
    ids.add(s.id);
    for (const v of s.versions) {
      if (
        !str(v.label, v.url, v.key) ||
        keys.has(v.key) ||
        !num(v.pos, v.visited) ||
        (v.practiceMs !== undefined &&
          (!v.practiceMs ||
            typeof v.practiceMs !== "object" ||
            Array.isArray(v.practiceMs) ||
            Object.entries(v.practiceMs).some(
              ([day, ms]) =>
                !/^(0|[1-9]\d{0,7})$/.test(day) || !num(ms) || ms > 90000000,
            ))) ||
        (v.lyricLeadMs !== undefined &&
          (!Number.isInteger(v.lyricLeadMs) ||
            Math.abs(v.lyricLeadMs) > 5000)) ||
        !Array.isArray(v.lines)
      )
        throw Error();
      if (
        v.key === "demo"
          ? s.id !== "demo" || v.url !== ""
          : v.key.startsWith("local:")
            ? !/^local:(audio|video):[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v.key) || v.url !== ""
            : videoKey(v.url) !== v.key
      )
        throw Error();
      keys.add(v.key);
      const lineIds = new Set();
      for (const l of v.lines) {
        if (
          !str(l.id, l.jp, l.kana, l.zh, l.note, l.grammar, l.grade) ||
          (l.ktvBreaks !== undefined &&
            (!Array.isArray(l.ktvBreaks) ||
              l.ktvBreaks.some(
                (n, i) =>
                  !Number.isInteger(n) ||
                  n <= 0 ||
                  n >= l.jp.length ||
                  (i > 0 && n <= l.ktvBreaks![i - 1]),
              ))) ||
          (l.analysis !== undefined && !validAnalysis(l.analysis, l.jp)) ||
          (l.ruby !== undefined && !validRuby(l.jp, l.ruby)) ||
          (l.cues !== undefined &&
            (!Array.isArray(l.cues) ||
              l.cues.some(
                (c, i) =>
                  !Array.isArray(c) ||
                  c.length !== 2 ||
                  !num(...c) ||
                  c[0] > l.jp.length ||
                  (i > 0 &&
                    (c[0] <= l.cues![i - 1][0] || c[1] < l.cues![i - 1][1])),
              ))) ||
          (l.terms !== undefined &&
            (!Array.isArray(l.terms) ||
              l.terms.some(
                (t) =>
                  !t ||
                  !str(t.base, t.surface, t.pos, t.reading, t.meaning) ||
                  !t.base ||
                  (t.bookmarked !== undefined &&
                    typeof t.bookmarked !== "boolean") ||
                  (t.review !== undefined &&
                    (!t.review ||
                      !num(t.review.at, t.review.streak, t.review.misses) ||
                      t.review.at > 8640000000000000 ||
                      t.review.streak > 4 ||
                      t.review.misses > 5)) ||
                  typeof t.learned !== "boolean",
              ))) ||
          !l.id ||
          lineIds.has(l.id) ||
          !num(l.a, l.b, l.date) ||
          (l.b && l.b <= l.a) ||
          (l.understood !== undefined && typeof l.understood !== "boolean") ||
          (l.memorized !== undefined && typeof l.memorized !== "boolean") ||
          typeof l.word !== "boolean" ||
          (l.grade && !grades.includes(l.grade))
        )
          throw Error();
        lineIds.add(l.id);
      }
    }
    for (const e of s.history)
      if (
        !num(e.date) ||
        !str(e.key, e.line, e.title, e.note, e.ref) ||
        !s.versions.some((v) => v.key === e.key)
      )
        throw Error();
  }
  return data.songs;
}
