import { useMemo } from "react";
import { AudioLines, Repeat, Square, Volume2 } from "lucide-react";
import type { Line } from "../../domain/types";
import type { Control } from "../player/player";
import { analyzedTokens } from "../../domain/reading/analysis";
import { blocks } from "../../domain/reading/ruby";
import { studyTokens, verbParts, type Token } from "../../domain/reading/study";
import { phrases } from "../../domain/reading/close-reading";
import { useTokens } from "./Furigana";

export type Preview = "word" | "line" | { pass: number; count: number } | null;
export type ListenKind = "word" | "line" | "repeat";
export function useStudyTokens(line?: Line) {
  const analysis = line?.analysis;
  const { tokens: local, failed } = useTokens(analysis ? "" : (line?.jp ?? ""));
  const original = useMemo(
    () => (analysis ? analyzedTokens(analysis) : local),
    [analysis, local],
  );
  const annotated = useMemo(() => {
    if ((!line?.ruby?.length && !line?.kana) || !original) return original;
    const parts = blocks(line, original);
    let offset = 0;
    return original.map((word): Token => {
      const start = offset;
      offset += word[0].length;
      const group = parts.filter((p) => p.start >= start && p.end <= offset);
      if (
        !group.some((p) => (p.source || line.kana) && p.reading) ||
        group.map((p) => p.base).join("") !== word[0]
      )
        return word;
      const t: Token = Object.assign([...word] as Token, {
        detail: word.detail,
      });
      t[1] = group.map((p) => p.reading || p.base).join("");
      return t;
    });
  }, [original, line]);

  const whole = useMemo(
    () => (analysis ? annotated : annotated && studyTokens(annotated)),
    [analysis, annotated],
  );
  const parts = useMemo(
    () => whole?.flatMap((t) => verbParts(t) ?? [t]),
    [whole],
  );

  return { whole, parts, failed };
}

export function useWordClip(
  line: Line,
  tokens: Token[] | undefined,
  token: Token | undefined,
  duration: number,
  lead: number,
) {
  const mediaTime = (ms: number) =>
    Math.max(0, Math.min(duration || Infinity, ms - lead));
  const phrase = useMemo(() => {
    if (!tokens || !token) return;
    const offset = tokens
      .slice(0, tokens.indexOf(token))
      .reduce((n, t) => n + t[0].length, 0);
    return phrases(line, tokens, duration ? duration + lead : 0).find(
      (p) => p.from <= offset && p.to > offset,
    );
  }, [line, tokens, token, duration, lead]);
  const row = phrase && {
    ...phrase,
    start: mediaTime(phrase.start),
    end: mediaTime(phrase.end),
  };

  return row;
}

export function startPreview(
  controller: { current: Control | null },
  a: number,
  b: number,
  kind: ListenKind,
  setPreview: (value: Preview) => void,
) {
  const count = 3;
  const series =
    kind === "repeat"
      ? {
          count,
          pass: 1,
          onPass: (pass: number) => setPreview({ pass, count }),
        }
      : undefined;
  const started = controller.current?.sample(a, b, true, series) ?? false;
  setPreview(!started ? null : kind === "repeat" ? { pass: 1, count } : kind);
  return started;
}

export function PreviewButtons({
  preview,
  valid,
  canPlayLine,
  play,
}: {
  preview: Preview;
  valid: boolean;
  canPlayLine: boolean;
  play: (kind?: ListenKind) => void;
}) {
  const series = typeof preview === "object" ? preview : null;
  return (
    <>
      <button
        className="replayWord"
        aria-label="听片段"
        title="从头听当前片段"
        data-playing={preview === "word"}
        disabled={!valid}
        onClick={() => play()}
      >
        <Volume2 />
        听片段
      </button>
      <button
        className="repeatWord"
        aria-label={series ? "停止连听" : "连听 3 遍"}
        title={series ? "停止连听" : "连听 3 遍，每遍间隔 0.4 秒"}
        data-playing={!!series}
        disabled={!valid && !series}
        onClick={() => play("repeat")}
      >
        {series ? (
          <>
            <Square fill="currentColor" />
            <span aria-live="polite">
              {series.pass} / {series.count}
            </span>
          </>
        ) : (
          <>
            <Repeat />
            连听 3 遍
          </>
        )}
      </button>
      <button
        className="compareLine"
        aria-label={preview === "line" ? "停止原句" : "听原句"}
        title="保留当前词卡，试听整句"
        data-playing={preview === "line"}
        disabled={!canPlayLine}
        onClick={() => play("line")}
      >
        {preview === "line" ? (
          <>
            <Square fill="currentColor" />
            停止
          </>
        ) : (
          <>
            <AudioLines />
            听原句
          </>
        )}
      </button>
    </>
  );
}
