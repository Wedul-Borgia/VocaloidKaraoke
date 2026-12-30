import type { Line, Token } from "../../domain/types.ts";
import { grades } from "../../domain/model.ts";

export function versionAdvice(lines: Line[], cue?: Line) {
  const lyrics = lines.filter((l) => l.jp.trim());
  const smooth = lyrics.filter((l) => l.grade === grades[2]).length;
  const hard = lyrics.find((l) => l.grade === grades[0]);
  const focus =
    hard ??
    lyrics.find((l) =>
      l.terms?.some((t) => t.bookmarked !== false && !t.learned),
    ) ??
    (cue?.jp.trim() ? cue : lyrics[0]);
  return {
    progress: lyrics.length
      ? "这个版本共 " + lyrics.length + " 句，你已标记 " + smooth + " 句唱顺。"
      : "这个版本还没有日文歌词。",
    focus,
    hard: !!hard,
  };
}

export function studyWord(
  line: Line,
  choices: Token[],
  base: (t: Token) => string,
) {
  // Only offer a word from the current segmentation, preserving its object identity.
  for (const term of line.terms ?? []) {
    if (term.bookmarked === false || term.learned) continue;
    const token = choices.find(
      (t) => t[0] === term.surface && base(t) === term.base,
    );
    if (token) return token;
  }
  return (
    choices.find((t) => t[0].length > 1 && !/^(助詞|助動詞|記号)/.test(t[3])) ??
    choices[0]
  );
}

export function lineAdvice(line: Line) {
  const analysis = line.analysis;
  const meaning =
    analysis?.summary?.trim() || line.zh.trim() || analysis?.zh.trim();
  const grammar =
    analysis?.grammar
      ?.find((row) => row.some((s) => s.trim()))
      ?.filter(Boolean)
      .join(" · ") ||
    line.grammar.trim() ||
    analysis?.structure.trim();
  return {
    meaning: meaning || "这句还没有中文释义。先听一遍，再点开不熟悉的词。",
    grammar: grammar || "还没有保存语法说明。可以先听句尾，再对照原文找动词。",
  };
}

export type Response = {
  text: string;
  action: "read" | "repeat" | "next" | "none";
  celebrate?: boolean;
};
export function ratingAdvice(
  before: string,
  after: string,
  hasNext: boolean,
): Response | undefined {
  if (!after) return;
  if (after === grades[0])
    return { text: "这句有点难？拆开慢听，再连起来唱吧。", action: "read" };
  if (after === grades[1])
    return {
      text:
        before === grades[0]
          ? "从还会卡到能跟唱了！再试一次吧。"
          : "这次试着稍微提前吸气，跟上句首。",
      action: "repeat",
    };
  if (after === grades[2])
    return {
      text: hasNext
        ? "这句已标记唱顺，接着试下一句吧。"
        : "最后一句唱顺了，休息一下吧！",
      action: hasNext ? "next" : "none",
      celebrate: true,
    };
}
export const replayAdvice: Response = {
  text: "这句已重唱三次。要拆开听听难词吗？",
  action: "read",
};
