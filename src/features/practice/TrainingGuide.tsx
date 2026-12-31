import {blank} from "../../domain/japanese";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Eye, AudioLines } from "lucide-react";
import type { Line } from "../../domain/types";
import {
  maskKeywords,
  trainingHint,
  type TrainingRound,
} from "../../domain/training";
import { Furigana } from "../reading/Furigana";

export function useTrainingGuide(
  round: TrainingRound | undefined,
  line: Line | undefined,
  pass: number,
  inGap: boolean,
  attempt: number,
  position: number,
  echo: number | null,
  offset: number,
  end?: number,
) {
  const [held, hold] = useState(false);
  const active = !!round && round.style !== "classic" && !!line;
  const hint = trainingHint(round?.style ?? "classic", attempt);
  const canPeek = active && !hint.zh;
  useEffect(() => {
    hold(false);
    if (!canPeek) return;
    function down(e: KeyboardEvent) {
      if (
        e.code !== "KeyH" ||
        e.repeat ||
        e.isComposing ||
        e.metaKey ||
        e.altKey ||
        e.ctrlKey ||
        e.defaultPrevented ||
        document.querySelector("dialog[open],[role=alertdialog],.songFinder") ||
        (e.target instanceof HTMLElement &&
          e.target.closest("input,textarea,select,[contenteditable]"))
      )
        return;
      e.preventDefault();
      hold(true);
    }
    function release() {
      hold(false);
    }
    function up(e: KeyboardEvent) {
      if (e.code === "KeyH") release();
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", release);
    };
  }, [canPeek, round]);
  const peek = canPeek && held;
  const text = useMemo(() => {
    if (!line || !active) return;
    if (peek) return line;
    if (hint.hidden) return;
    if (!hint.masked) return line;
    return {
      ...line,
      jp: round?.style === "fill" ? blank(line.jp)?.prompt ?? "" : maskKeywords(line.jp),
      kana: "",
      ruby: undefined,
      zh: "",
      analysis: undefined,
    };
  }, [active, line, hint.hidden, hint.masked, peek, round?.style]);
  if (!active) return;
  const pos = (echo ?? position) + offset;
  const left = line.a - pos;
  const span = Math.max(
    1,
    (end !== undefined ? end + offset : line.b) - line.a,
  );
  const progress = !pass
    ? 0
    : inGap
      ? 1
      : Math.max(0, Math.min(1, (pos - line.a) / span));
  const marks = line.cues
    ?.map(([, ms]) => ms / span)
    .filter((t) => t > 0 && t < 1);
  const phase = !pass
    ? "等待练唱"
    : inGap
      ? "准备下一遍"
      : echo !== null
        ? "轮到你唱"
        : left > 0
          ? Math.ceil(left / 1000) + " 秒后起唱"
          : round.style === "echo"
            ? "听原唱"
            : "跟唱";
  return {
    text,
    phase,
    progress,
    marks,
    pos,
    label: hint.label,
    attempt,
    count: round.passes,
    kana: peek || hint.kana,
    zh: peek || hint.zh,
    canPeek,
    peek,
    hold,
  };
}
export type Guide = NonNullable<ReturnType<typeof useTrainingGuide>>;

function Reveal({ guide: g }: { guide: Guide }) {
  return (
    <button
      className="peekLyrics"
      aria-label="按住查看原文"
      aria-keyshortcuts="H"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        g.hold(true);
      }}
      onLostPointerCapture={() => g.hold(false)}
      onPointerUp={() => g.hold(false)}
      onPointerCancel={() => g.hold(false)}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          g.hold(true);
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") g.hold(false);
      }}
      onBlur={() => g.hold(false)}
    >
      <Eye />
      按住看原文 <kbd>H</kbd>
    </button>
  );
}

export function GuideText({
  guide: g,
  caption = false,
}: {
  guide: Guide;
  caption?: boolean;
}) {
  const line = g.text;
  return (
    <div className={caption ? "guideStrip" : "guidePrompt"}>
      <div className="guidePhase">
        <span>{g.phase}</span>
        {!caption && (
          <>
            {g.attempt} / {g.count} 遍 · {g.label}
          </>
        )}
      </div>
      <div
        className="guideLine"
        lang="ja"
        style={
          {
            "--glyphs": Array.from(line?.jp || "").length || 1,
          } as CSSProperties
        }
      >
        {line ? (
          <span
            className={caption ? "karaoke" : undefined}
            style={
              { "--elapsed": Math.max(0, g.pos - line.a) } as CSSProperties
            }
          >
            {!caption && !g.kana ? (
              line.jp
            ) : (
              <Furigana
                text={line.jp}
                manual={line.kana}
                ruby={line.ruby}
                line={caption ? line : undefined}
                kana={g.kana}
              />
            )}
          </span>
        ) : (
          <span className="blindCue" lang="zh">
            <AudioLines />
            {g.label==="听写整句" ? "听写整句" : "凭记忆唱"}
          </span>
        )}
      </div>
      {g.zh && line && <p>{line.zh || line.analysis?.zh}</p>}
      {caption && (
        <div className="guideTrack">
          <progress value={g.progress} max={1} aria-label="本句进度" />
          {g.marks?.map((mark, i) => (
            <i
              key={i}
              aria-hidden="true"
              className={g.progress >= mark ? "sung" : undefined}
              style={{ left: mark * 100 + "%" }}
            />
          ))}
        </div>
      )}
      {g.canPeek && <Reveal guide={g} />}
    </div>
  );
}
