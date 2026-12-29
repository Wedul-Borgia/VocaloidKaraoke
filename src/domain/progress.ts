import { grades, isRating, journalEntries } from "./model.ts";
import { localDay } from "./daily.ts";
import type { Song, Version, Entry } from "./types.ts";

// Wall-clock time, not media position. Reject stalls, seeks and suspended tabs.
export function practiceDelta(elapsed: number, advance: number) {
  if (
    elapsed <= 0 ||
    elapsed > 1000 ||
    advance <= 0 ||
    advance > elapsed * 2.5 + 100
  )
    return 0;
  return elapsed;
}
export function formatDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  if (ms > 0 && seconds === 0) return "不足 1 秒";
  if (seconds < 60) return seconds + " 秒";
  return (
    Math.floor(seconds / 60) +
    " 分" +
    (seconds % 60 ? " " + (seconds % 60) + " 秒" : "")
  );
}
export function percent(count: number, total: number) {
  return total ? Math.round((count * 100) / total) : 0;
}
export function songProgress(song: Song, v: Version) {
  const lines = v.lines.filter((l) => l.jp.trim());
  const byLine = new Map(lines.map((l) => [l.id, [] as Entry[]]));
  const history = journalEntries(song)
    .filter((e) => e.key === v.key && isRating(e) && byLine.has(e.line))
    .sort((a, b) => b.date - a.date);
  for (const e of history) byLine.get(e.line)!.push(e);
  const words = new Map<string, boolean>();
  let understood = 0,
    following = 0,
    memorized = 0;
  const counts = [0, 0, 0, 0];
  const rows = lines.map((line, index) => {
    const level = grades.indexOf(line.grade) + 1;
    counts[level]++;
    if (level >= 2) following++;
    if (line.understood) understood++;
    if (line.memorized) memorized++;
    for (const term of line.terms ?? []) {
      if (term.bookmarked === false) continue;
      const id = JSON.stringify([term.base, term.pos]);
      words.set(id, (words.get(id) ?? true) && term.learned);
    }
    const past = byLine.get(line.id)!;
    // Older backups can contain a current grade with no matching history.
    if (line.grade && (!past.length || line.date > past[0].date)) {
      const entry = {
        key: v.key,
        title: line.grade,
        line: line.id,
        date: line.date,
        ref: "",
        note: line.jp,
      };
      past.unshift(entry);
      if (line.date) history.push(entry);
    }
    return {
      line,
      index,
      level,
      past,
      misses: past.filter((e) => e.title === grades[0]).length,
    };
  });
  const difficult = rows
    .filter((r) => r.misses > 0)
    .sort(
      (a, b) =>
        Number(a.level === 3) - Number(b.level === 3) ||
        b.misses - a.misses ||
        b.line.date - a.line.date,
    );
  const total = lines.length;
  return {
    rows,
    total,
    counts,
    difficult,
    understood,
    following,
    memorized,
    mastery: percent(understood + following + memorized, 3 * total),
    known: [...words.values()].filter(Boolean).length,
    words: words.size,
    history: history.sort((a, b) => b.date - a.date),
  };
}

export function practiceWeek(
  v: Version,
  history: Entry[],
  today: number,
  offset = 0,
  through = today,
) {
  const start = today - ((today + 3) % 7) - 7 * offset;
  const days = Array.from({ length: 7 }, (_, i) => ({
    day: start + i,
    ms: start + i > through ? 0 : (v.practiceMs?.[start + i] ?? 0),
    rated: 0,
    smooth: 0,
  }));
  for (const e of history) {
    if (!e.date) continue;
    const day = localDay(e.date);
    if (day > through) continue;
    const bucket = days[day - start];
    if (bucket) {
      bucket.rated++;
      if (e.title === grades[2]) bucket.smooth++;
    }
  }
  const total = days.reduce((sum, d) => sum + d.ms, 0);
  const ratings = days.reduce((sum, d) => sum + d.rated, 0);
  const smooth = days.reduce((sum, d) => sum + d.smooth, 0);
  return { days, total, ratings, smooth, start };
}
