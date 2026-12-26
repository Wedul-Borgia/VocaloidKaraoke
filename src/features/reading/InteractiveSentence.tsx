import { memo, useMemo } from "react";
import type { Line } from "../../domain/model";
import type { Token } from "../../domain/reading/study";
import { blocks } from "../../domain/reading/ruby";

export const selectable = (t: Token) => t[3] !== "記号" && !!t[0].trim();

// Keep original character offsets. Repeated words can have different cues and readings.
export const InteractiveSentence = memo(function InteractiveSentence({
  line,
  tokens,
  selected,
  show,
}: {
  line: Line;
  tokens: Token[];
  selected: number;
  show: (token: Token) => void;
}) {
  const words = useMemo(() => {
    const ruby = blocks(line, tokens);
    let offset = 0;
    return tokens.map((t) => {
      const start = offset;
      offset += t[0].length;
      const parts = ruby.filter(
        (part) => part.start >= start && part.end <= offset,
      );
      // A manual ruby can straddle a split. Never drop or duplicate the written text.
      if (parts.map((p) => p.base).join("") !== t[0]) return t[0];
      return parts.map((p) =>
        p.reading ? (
          <ruby key={p.start}>
            {p.base}
            <rt>{p.reading}</rt>
          </ruby>
        ) : (
          p.base
        ),
      );
    });
  }, [line, tokens]);
  return (
    <div className="segments sentenceTokens" lang="ja">
      {tokens.map((t, n) =>
        selectable(t) ? (
          <button
            key={n}
            data-token={n}
            aria-pressed={selected === n}
            aria-label={t[0]}
            onClick={() => show(t)}
          >
            {words[n]}
          </button>
        ) : (
          <span key={n}>{t[0]}</span>
        ),
      )}
    </div>
  );
});
