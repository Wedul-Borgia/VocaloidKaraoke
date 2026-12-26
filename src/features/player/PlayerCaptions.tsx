import { useMemo, type CSSProperties } from "react";
import { Repeat2 } from "lucide-react";
import type { Line } from "../../domain/model";
import { ktvSegments } from "../../domain/lyrics/timeline";
import { blocks } from "../../domain/reading/ruby";
import { Furigana, useTokens } from "../reading/Furigana";
import {
  CaptionText,
  useCaptionReveal,
  useCaptionTransition,
} from "./CaptionReveal";
import { CaptionRest } from "./Ktv";

type Display = {
  kana: boolean;
  zh: boolean;
  duration: number;
  sweep: number;
  pos: number;
  lookup?: { current: ((offset: number) => void) | null };
};

function useSegments(line: Line | undefined, duration: number) {
  const { tokens } = useTokens(line?.ktvBreaks?.length ? line.jp : "");
  return useMemo(() => {
    if (!line) return [];
    return line.ktvBreaks?.length
      ? ktvSegments(line, blocks(line, tokens ?? []), duration)
      : [line];
  }, [line, tokens, duration]);
}

function CaptionLine({
  row,
  role,
  pos,
  sweep,
  duration,
  kana,
  zh,
  lookup,
  start = 0,
  promoted = false,
}: Display & {
  row: Line;
  role: "current" | "preview" | "leaving" | "editor";
  start?: number;
  promoted?: boolean;
}) {
  const preview = role === "preview";
  // A keyed preview keeps its DOM on promotion. Finish any stagger immediately
  // so even a very short lead-in leaves every syllable readable at its cue.
  const reveal =
    preview || (role === "current" && !promoted) ? row.id : undefined;
  const { ref } = useCaptionReveal<HTMLDivElement>(reveal, row.jp);
  const content = (
    <>
      <div
        lang="ja"
        ref={ref}
        className={
          preview
            ? "nextCaption"
            : role === "leaving"
              ? "pastCaption"
              : "jpCaption"
        }
        style={
          {
            "--glyphs": Math.max(1, Array.from(row.jp || row.note).length),
          } as CSSProperties
        }
      >
        {row.jp ? (
          <span
            className={lookup ? "karaoke canStudy" : "karaoke"}
            onClick={
              lookup
                ? (e) => {
                    const idx = (e.target as HTMLElement).closest<HTMLElement>(
                      "[data-offset]",
                    )?.dataset.offset;
                    if (idx !== undefined)
                      lookup.current?.(start + Number(idx));
                  }
                : undefined
            }
            key={sweep}
            style={
              {
                "--elapsed": preview ? 0 : Math.max(0, pos - row.a),
              } as CSSProperties
            }
          >
            <Furigana
              text={row.jp}
              manual={row.kana}
              line={row}
              duration={duration}
              kana={kana}
              warn={!preview}
            />
          </span>
        ) : (
          row.note || "♪"
        )}
      </div>
      {zh && row.zh && (
        <small
          className="translation"
          style={{ "--length": Array.from(row.zh).length } as CSSProperties}
        >
          {role === "editor" ? (
            row.zh
          ) : (
            <CaptionText id={reveal} text={row.zh} />
          )}
        </small>
      )}
    </>
  );
  if (role === "editor") return content;
  return (
    <div
      className={"captionSlot " + role}
      aria-hidden={role === "leaving" || undefined}
    >
      {content}
    </div>
  );
}

export function PlayerCaptions({
  line,
  lyrics,
  dual,
  looping,
  drill,
  ...display
}: Display & {
  line?: Line;
  lyrics: Line[];
  dual: boolean;
  looping: boolean;
  drill?: { next?: Line };
}) {
  const { pos, duration } = display;
  // Follow the media clock even when the reading panel is locked elsewhere.
  const following =
    !dual || looping
      ? undefined
      : drill
        ? drill.next
        : lyrics.find((l) => l.a > pos);
  const parts = useSegments(dual ? line : undefined, duration);
  const upcoming = useSegments(following, duration);
  const index = Math.max(
    0,
    parts.findLastIndex((p) => p.a <= pos),
  );
  const current = parts[index];
  const within = parts[index + 1];
  const preview = within ?? upcoming[0];
  const { leaving, promoted, finish } = useCaptionTransition(current, preview);
  if (!dual)
    return (
      <div className="lyrics playerCaptions">
        {line ? (
          <CaptionLine key={line.id} row={line} role="editor" {...display} />
        ) : (
          <span>♪</span>
        )}
      </div>
    );
  const prior =
    !current && preview ? lyrics.findLast((l) => l.a <= pos) : undefined;
  const offset = parts.slice(0, index).reduce((n, p) => n + p.jp.length, 0);
  return (
    <div
      className="lyrics playerCaptions dualCaptions"
      onAnimationEnd={(e) => {
        if (e.animationName === "caption-out") finish();
      }}
    >
      {!current && (
        <div className="captionCue">
          {preview ? (
            <CaptionRest
              remaining={preview.a - pos}
              rest={preview.a - (prior?.b || 0)}
              intro={!prior}
            />
          ) : (
            "♪"
          )}
        </div>
      )}
      {(
        [
          { row: leaving, role: "leaving" },
          { row: current, role: "current" },
          { row: preview, role: "preview" },
        ] as const
      ).map(
        ({ row, role }) =>
          row && (
            <CaptionLine
              key={row.id}
              {...display}
              row={row}
              role={role}
              promoted={promoted}
              start={offset}
              lookup={role === "current" ? display.lookup : undefined}
              zh={display.zh && !(role === "preview" && within)}
            />
          ),
      )}
      {looping && current && !preview && (
        <div className="captionCue loopCue">
          <Repeat2 size={16} />
          单句循环
        </div>
      )}
    </div>
  );
}
