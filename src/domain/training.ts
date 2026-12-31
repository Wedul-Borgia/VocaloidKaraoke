import { grades } from "./model.ts";
import { bounds } from "./practice.ts";
import type { Line, LineRef, Version } from "./types.ts";

export const trainingStyles = {
  classic: "自由练唱",
  echo: "听一句唱一句",
  fade: "渐隐歌词",
  mask: "关键词遮挡",
  blind: "完全脱稿",
  dictation: "歌词听写",
  fill: "歌词填空",
};
export type TrainingStyle = keyof typeof trainingStyles;
const hints = [
  "完整提示",
  "原文与假名",
  "仅原文",
  "关键词遮挡",
  "完全脱稿",
] as const;

export function trainingHint(style: TrainingStyle, pass: number) {
  const level =
    style === "fade"
      ? Math.max(0, Math.min(4, pass - 1))
      : style === "mask" || style === "fill"
        ? 3
        : style === "blind" || style === "dictation"
          ? 4
          : 0;
  return {
    label: style === "dictation" ? "听写整句" : style === "fill" ? "填写空缺" : hints[level],
    kana: level <= 1,
    zh: level === 0,
    masked: level === 3,
    hidden: level === 4,
  };
}

const words = new Intl.Segmenter("ja", { granularity: "word" });
// Use a stable mask across replays. Keep punctuation and particles for context.
export function maskKeywords(text: string) {
  const tokens = Array.from(words.segment(text)).filter((t) => t.isWordLike);
  const content = tokens.filter(
    (t) =>
      !/^(は|を|が|の|て|で|に|と|も|へ|か|な|よ|ね|から|まで|です|ます|た|だ|し|い|ない)$/.test(
        t.segment,
      ),
  );
  const choices = content.length ? content : tokens;
  if (!choices.length) return "＿";
  const chars = text.split("");
  for (let i = 0; i < choices.length; i += 2) {
    const { index, segment } = choices[i];
    chars.fill("＿", index, index + segment.length);
  }
  return chars.join("");
}

export type TrainingTarget = {
  key: string;
  id: string;
  name: string;
  jp: string;
  before: string;
};
export type TrainingRound = {
  fromJournal: boolean;
  daily?: boolean;
  style: TrainingStyle;
  items: TrainingTarget[];
  checks?: (boolean | null)[];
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
