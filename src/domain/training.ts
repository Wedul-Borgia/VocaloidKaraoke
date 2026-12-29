import { grades } from "./model.ts";
import { bounds } from "./practice.ts";
import type { Line, LineRef, Version } from "./types.ts";

export type TrainingTarget = {
  key: string;
  id: string;
  name: string;
  jp: string;
  before: string;
};
export type TrainingRound = {
  fromJournal: boolean;
  items: TrainingTarget[];
  answers: string[]; // Empty string records a skip, never a rating reset.
  lead: number;
  passes: number;
  gap: number;
  finished?: boolean;
};

export function trainingTarget({ s, v, l }: LineRef): TrainingTarget {
  return {
    key: v.key,
    id: l.id,
    name: s.name + " · " + v.label,
    jp: l.jp,
    before: l.grade,
  };
}

export function trainingWindow(
  v: Version,
  l: Line,
  duration: number,
  lead: number,
) {
  if (!l.jp.trim()) return;
  const range = bounds(v.lines, l, v.lyricLeadMs ?? 0, duration);
  if (!range) return;
  return { a: Math.max(0, range.a - lead), b: range.b };
}

export function currentTarget(round: TrainingRound) {
  return round.items[Math.min(round.answers.length, round.items.length - 1)];
}

export function trainingSummary({ items, answers }: TrainingRound) {
  const improved: (TrainingTarget & { after: string })[] = [],
    retry: TrainingTarget[] = [];
  let smooth = 0,
    rated = 0;
  items.forEach((item, i) => {
    const grade = answers[i];
    if (grade) {
      rated++;
      if (item.before && grades.indexOf(grade) > grades.indexOf(item.before))
        improved.push({ ...item, after: grade });
    }
    if (grade === grades[2]) smooth++;
    else retry.push({ ...item, before: grade || item.before });
  });
  return { rated, smooth, improved, retry };
}
