import { empty, type Line } from "../model.ts";
import { parseTimed, type Match } from "./lyrics.ts";

// YRC uses absolute millisecond word starts and a duration for each line.
export function parseYrc(text: string) {
  const rows: Line[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const header = raw.match(/^\[(\d+),(\d+)\]/);
    if (!header) continue;
    const a = Number(header[1]),
      b = a + Number(header[2]);
    if (!Number.isSafeInteger(b) || b <= a) continue;
    const cues: [number, number][] = [];
    let jp = "",
      end = 0;
    for (const token of raw.matchAll(
      /\((\d+),(\d+),-?\d+\)(.*?)(?=\(\d+,\d+,-?\d+\)|$)/g,
    )) {
      const ms = Number(token[1]) - a;
      if (!token[3]) continue;
      if (ms >= 0 && ms < b - a && ms >= (cues.at(-1)?.[1] ?? 0)) {
        cues.push([jp.length, ms]);
        end = Math.min(b - a, ms + Number(token[2]));
      }
      jp += token[3];
    }
    if (!jp.trim() || !cues.length) continue;
    if (end > cues[cues.length - 1][1]) cues.push([jp.length, end]);
    rows.push({ ...empty(a), jp, b, cues });
  }
  return rows.sort((x, y) => x.a - y.a);
}
export function pairTranslation(lines: Line[], raw: string) {
  const translations = parseTimed(raw);
  const used = new Set<number>();
  const pairs = new Map<number, string>();
  // Reserve exact matches first. Never shift all later translations after a missing line.
  for (const max of [0, 650]) {
    lines.forEach((line, i) => {
      if (pairs.has(i)) return;
      let best = -1,
        dist = max + 1;
      translations.forEach((t, j) => {
        const delta = Math.abs(t.a - line.a);
        if (!used.has(j) && delta < dist && t.jp !== "//") {
          best = j;
          dist = delta;
        }
      });
      if (best >= 0) {
        used.add(best);
        pairs.set(i, translations[best].jp);
      }
    });
  }
  return lines.map((l, i) => ({ ...l, zh: pairs.get(i) ?? l.zh }));
}
export function enhanced(line: Line) {
  return (
    line.cues?.some(([at, ms]) => at > 0 && at < line.jp.length && ms > 0) ??
    false
  );
}
export function parseKrc(text: string, translations: string[] = []) {
  const rows: Line[] = [];
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    const head = raw.match(/^\[(\d+),(\d+)\]/);
    if (!head) continue;
    const a = Number(head[1]);
    // Reuse the YRC parser after converting relative offsets to absolute time.
    const normalized = raw.replace(
      /<(\d+),(\d+),(-?\d+)>/g,
      (_, offset, duration, flag) =>
        "(" + (a + Number(offset)) + "," + duration + "," + flag + ")",
    );
    const row = parseYrc(normalized)[0];
    if (!row) continue;
    const zh = translations[i];
    if (zh && zh !== "//" && zh !== row.jp) row.zh = zh;
    rows.push(row);
  }
  return rows.sort((a, b) => a.a - b.a);
}
export function candidate(m: Match, source: string) {
  const timed = m.krc
    ? parseKrc(m.krc, m.translatedRows)
    : parseYrc(m.yrc || "");
  const rows = timed.length ? timed : parseTimed(m.syncedLyrics || "");
  const translation = timed.length
    ? m.wordTranslation || m.translation
    : m.translation || m.wordTranslation;
  const lines = translation ? pairTranslation(rows, translation) : rows;
  return {
    ...m,
    source,
    lines,
    rich: lines.some(enhanced),
    translated: lines.some((l) => !!l.zh),
  };
}
export type Result = ReturnType<typeof candidate>;
export function rank(x: Result) {
  return (
    Number(x.rich) * 4 + Number(x.translated) * 2 + Number(!!x.lines.length)
  );
}
export function mergePreview(lines: Line[], draft: Line[]) {
  const byTime = new Map(draft.map((l) => [l.a, l]));
  const taken = new Set(lines.map((l) => l.a));
  let upgrades = 0;
  const merged = lines.map((l) => {
    const match = byTime.get(l.a);
    if (!match || !l.jp || match.jp.trim() !== l.jp.trim()) return l;
    const addCues = !enhanced(l) && enhanced(match) && match.jp === l.jp;
    const addZh = !l.zh && !!match.zh;
    const addRuby =
      !l.kana && !l.ruby?.length && match.ruby?.length && match.jp === l.jp;
    if (!addCues && !addZh && !addRuby) return l;
    upgrades++;
    return {
      ...l,
      ...(addRuby ? { ruby: match.ruby } : {}),
      ...(addCues ? { cues: match.cues } : {}),
      zh: l.zh || match.zh,
    };
  });
  const fresh = draft.filter((l) => !taken.has(l.a));
  return { fresh, upgrades, merged: [...merged, ...fresh] };
}

// The incoming timeline determines which lyrics exist. Match each old line
// at most once, so repeated choruses keep their own notes and identity.
export function replaceLyrics(lines: Line[], draft: Line[]) {
  const markers = lines.filter((l) => !l.jp.trim());
  const available = new Set(lines.filter((l) => l.jp.trim()));
  const hasWork = (l: Line) =>
    Boolean(
      l.date ||
      l.note ||
      l.grade ||
      l.understood ||
      l.memorized ||
      l.word ||
      l.analysis ||
      l.terms?.length ||
      l.ruby?.some((r) => r.source === "manual"),
    );
  const groups = new Map<string, Line[]>();
  for (const l of available) {
    const key = l.jp.trim();
    const group = groups.get(key) ?? [];
    group.push(l);
    groups.set(key, group);
  }
  const remaining = new Map<string, number>();
  for (const row of draft) {
    const key = row.jp.trim();
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  const merged = draft.map((row) => {
    const key = row.jp.trim();
    const occurrences = remaining.get(key)!;
    remaining.set(key, occurrences - 1);
    const candidates = groups
      .get(row.jp.trim())
      ?.filter((l) => available.has(l));
    if (!candidates?.length) return row;
    const distance = (l: Line) => Math.abs(l.a - row.a);
    // Equal occurrence counts preserve verse order even after a large shift.
    const old =
      candidates.length === occurrences
        ? candidates[0]
        : candidates.sort((a, b) => {
            // Prefer a nearby annotated duplicate over an unedited copy.
            if (
              distance(a) <= 1500 &&
              distance(b) <= 1500 &&
              hasWork(a) !== hasWork(b)
            )
              return Number(hasWork(b)) - Number(hasWork(a));
            return distance(a) - distance(b);
          })[0];
    available.delete(old);
    const same = old.jp === row.jp;
    const manual = same
      ? old.ruby?.filter((r) => r.source === "manual")
      : undefined;
    const ruby = manual?.length
      ? [
          ...manual,
          ...(row.ruby ?? old.ruby ?? []).filter((r) =>
            manual.every((m) => m.end <= r.start || m.start >= r.end),
          ),
        ].sort((a, b) => a.start - b.start)
      : (row.ruby ?? (same ? old.ruby : undefined));
    return {
      ...old,
      ktvBreaks: same ? old.ktvBreaks : undefined,
      analysis: same ? old.analysis : undefined,
      a: row.a,
      b: row.b,
      jp: row.jp,
      cues: row.cues,
      ruby,
      kana: old.kana || row.kana,
      grammar: old.grammar || row.grammar,
      zh: (old.date && old.zh) || row.zh || old.zh,
    };
  });
  return {
    merged: [...merged, ...markers],
    lost: [...available].filter(hasWork).length,
    previous: lines.length - markers.length,
  };
}

export function protectedLine(l: Line) {
  return !!(
    l.analysis ||
    l.ruby?.length ||
    l.terms?.length ||
    l.date ||
    l.note ||
    l.grammar ||
    l.word ||
    l.grade ||
    l.understood ||
    l.memorized ||
    l.kana ||
    l.zh ||
    !l.jp
  );
}
