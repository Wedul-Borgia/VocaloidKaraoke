import { grades, isRating } from "./model.ts";
import { trainingTarget, type TrainingRound } from "./training.ts";
import type { LineRef, SavedTerm, Song } from "./types.ts";

const DAY = 86400000;
// Calendar dates in the user's time zone, including short and long DST days.
export function localDay(at: number) {
  const d = new Date(at);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
}
export function reviewTerm(
  term: SavedTerm,
  known: boolean,
  at: number,
): SavedTerm {
  const old = term.review;
  const sameDay = old && localDay(old.at) === localDay(at);
  const streak = known
    ? Math.min(4, (old?.streak ?? 0) + (sameDay && old.streak ? 0 : 1))
    : 0;
  const misses = Math.max(
    0,
    Math.min(
      5,
      (old?.misses ?? 0) +
        (known ? (sameDay ? 0 : -1) : sameDay && !old.streak ? 0 : 1),
    ),
  );
  return { ...term, learned: known, review: { at, streak, misses } };
}

type Source = LineRef & { term: SavedTerm };
type Candidate = {
  source: LineRef | Source;
  seconds: number;
  priority: number;
  reason: string;
};

function historyFor(song: Song) {
  const history = new Map<string, Map<number, string>>();
  for (const e of song.history
    .filter(isRating)
    .sort((a, b) => b.date - a.date)) {
    const id = JSON.stringify([e.key, e.line]);
    let dates = history.get(id);
    if (!dates) {
      dates = new Map();
      history.set(id, dates);
    }
    if (dates.size >= 5) continue;
    const day = localDay(e.date);
    if (!dates.has(day)) dates.set(day, e.title);
  }
  return history;
}

export function dailyPlan(lines: LineRef[], minutes: number, today: number) {
  const candidates: Candidate[] = [];
  const histories = new Map<Song, ReturnType<typeof historyFor>>();
  let next = Infinity,
    reviewed = 0;
  function add(
    source: Candidate["source"],
    cost: number,
    last: number,
    interval: number,
    priority: number,
    reason: string,
  ) {
    const day = last ? localDay(last) : undefined;
    if (day === today) reviewed++;
    const due = day === undefined ? today : day + interval;
    if (due > today) {
      next = Math.min(next, due);
      return;
    }
    const late = today - due;
    candidates.push({
      source,
      seconds: cost,
      priority: priority + Math.min(10, late),
      reason: reason + (late > 0 ? " · 逾期 " + late + " 天" : ""),
    });
  }
  // Lines arrive in review order. Resolve missing end times once per version.
  const ends = new Map<string, Map<number, number>>();
  for (const row of lines) {
    const { l, v, s } = row;
    for (const term of l.terms ?? []) {
      if (term.bookmarked === false) continue;
      const r = term.review;
      const interval = term.learned ? [3, 3, 7, 14, 30][r?.streak ?? 0] : 1;
      add(
        { ...row, term },
        20,
        r?.at ?? 0,
        interval,
        (term.learned ? 0 : 6) + (r?.misses ?? 0) * 2,
        term.learned ? "巩固已掌握" : r ? "上次稍后再练" : "未掌握",
      );
    }
    if (!l.grade || !l.jp.trim()) continue;
    if (!l.b && !ends.has(v.key)) {
      const map = new Map<number, number>();
      let nextStart = 0;
      for (let i = v.lines.length - 1; i >= 0; i--) {
        const line = v.lines[i];
        if (!line.jp.trim()) continue;
        if (nextStart > line.a) map.set(line.a, nextStart);
        nextStart = line.a;
      }
      ends.set(v.key, map);
    }
    const end = l.b || ends.get(v.key)?.get(l.a);
    if (!end || end <= Math.max(l.a, v.lyricLeadMs ?? 0)) continue;
    if (!histories.has(s)) histories.set(s, historyFor(s));
    const dates = histories.get(s)!.get(JSON.stringify([v.key, l.id]));
    const past = [...(dates ?? [])]
      .filter(([day]) => day < localDay(l.date))
      .slice(0, 4)
      .map(([, grade]) => grade);
    const difficult = past.filter((x) => x === grades[0]).length;
    const smooth = l.grade === grades[2];
    const interval = smooth
      ? past[0] === grades[2]
        ? past[1] === grades[2]
          ? 30
          : 14
        : 7
      : l.grade === grades[0]
        ? 1
        : 3;
    const seconds = Math.ceil((end - l.a) / 1000) + 15;
    add(
      row,
      seconds,
      l.date,
      interval,
      (smooth ? 0 : l.grade === grades[0] ? 8 : 4) + 2 * difficult,
      difficult && !smooth ? "反复卡顿" : smooth ? "到期复唱" : l.grade,
    );
  }
  candidates.sort((a, b) => b.priority - a.priority);
  const chosen: Candidate[] = [];
  const budget = minutes * 60;
  let seconds = 0;
  function take(item: Candidate) {
    chosen.push(item);
    seconds += item.seconds;
  }
  // Reserve room for both activities before filling the remaining time.
  for (const word of [true, false]) {
    const first = candidates.find(
      (c) => "term" in c.source === word && c.seconds + seconds <= budget,
    );
    if (first) take(first);
  }
  const reserved = new Set(chosen);
  for (const c of candidates)
    if (!reserved.has(c) && seconds + c.seconds <= budget) take(c);
  if (!chosen.length && candidates.length) take(candidates[0]);
  const words: Source[] = [];
  const batches = new Map<string, LineRef[]>();
  for (const { source } of chosen) {
    if ("term" in source) words.push(source);
    else {
      const key = source.v.key;
      if (!batches.has(key)) batches.set(key, []);
      batches.get(key)!.push(source);
    }
  }
  const sentences = [...batches.values()].flatMap((rows) =>
    rows.sort((a, b) => a.l.a - b.l.a),
  );
  const bySource = new Map(chosen.map((c) => [c.source, c]));
  const preview = words
    .map((row) => bySource.get(row)!)
    .concat(sentences.map((row) => bySource.get(row)!));
  return {
    words,
    sentences,
    preview,
    seconds,
    reviewed,
    next,
    due: candidates.length,
  };
}
export type DailyPlan = ReturnType<typeof dailyPlan>;
export function dailyTraining(plan: DailyPlan): TrainingRound {
  return {
    daily: true,
    fromJournal: false,
    items: plan.sentences.map(trainingTarget),
    answers: [],
    style: "classic",
    lead: 2000,
    gap: 1000,
    passes: 1,
  };
}
