import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Line } from "../../domain/types";
import { useTokens } from "../reading/Furigana";
import { useCompanion, useDesktop } from "./useCompanion";
import { useAvatar } from "./useAvatar";
import { interpolate, vocalFrame, vocalLine } from "./performance";
import "./stage.css";

export function useStagePartner(enabled: boolean) {
  const wide = useDesktop();
  const { model, prefs, preferences, busy } = useCompanion(wide && enabled);
  if (!wide || !enabled || !model || prefs.hidden) return null;
  return { model, prefs, preferences, busy, side: prefs.stage ?? "right" };
}
type Partner = NonNullable<ReturnType<typeof useStagePartner>>;
export function StagePlacement({ partner }: { partner: Partner }) {
  return (
    <section>
      <div className="stagePlacement">
        <strong>练歌伴侣</strong>
        <div role="group" aria-label="伴侣位置">
          {(["left", "right", "off"] as const).map((side, i) => (
            <button
              key={side}
              disabled={partner.busy}
              aria-pressed={partner.side === side}
              onClick={() => partner.preferences({ stage: side })}
            >
              {["靠左", "靠右", "隐藏"][i]}
            </button>
          ))}
        </div>
      </div>
      {!partner.model.expressions.唱歌 && (
        <small>
          未载入唱歌表情。若文件夹含「唱歌.exp3.json」，请在首页重新选择模型并替换记忆。
        </small>
      )}
      {partner.model.credits && <small>{partner.model.credits}</small>}
    </section>
  );
}

type Props = {
  partner: Partner;
  line?: Line;
  lyrics: Line[];
  duration: number;
  position: number;
  playing: boolean;
  rate: number;
  external: boolean;
};

export function StageCompanion({
  partner,
  line,
  lyrics,
  duration,
  position,
  playing,
  rate,
  external,
}: Props) {
  const { model, prefs, side } = partner;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(0);
  const current = line?.jp.trim() ? line : undefined;
  const { tokens } = useTokens(current?.jp ?? "");
  const phrase = useMemo(
    () => (current ? vocalLine(current, tokens ?? [], duration) : undefined),
    [current, tokens, duration],
  );
  const timing = useRef({ position, playing, rate, stamp: 0 });
  const score = useRef<{
    phrase: typeof phrase;
    previousEnd?: number;
    nextStart?: number;
  }>({ phrase });
  useLayoutEffect(() => {
    timing.current = { position, playing, rate, stamp: performance.now() };
  }, [position, playing, rate]);
  useLayoutEffect(() => {
    if (phrase && position < phrase.end) {
      score.current = { phrase };
      return;
    }
    const prior = lyrics.findLast((l) => l.a <= position);
    score.current = {
      phrase,
      previousEnd: prior?.b || phrase?.end || prior?.a,
      nextStart: lyrics.find((l) => l.a > position)?.a,
    };
  }, [lyrics, position, phrase]);
  const frame = useMemo(
    () => (now: number) =>
      vocalFrame(
        interpolate(timing.current, now),
        score.current.phrase,
        score.current,
      ),
    [],
  );
  // The small companion never needs a full 4K atlas beside a playing video.
  useAvatar(
    canvas,
    model,
    Math.min(2048, prefs.limit),
    setReady,
    () => setError(true),
    frame,
  );
  return (
    <div className="stagePartner" data-side={side} data-external={external}>
      {error ? (
        <span role="status">伴侣加载失败</span>
      ) : (
        <canvas
          ref={canvas}
          data-ready={!!ready}
          data-mini={prefs.mini}
          data-watermark={prefs.marked}
          aria-label="Live2D 伴唱"
          role="img"
        />
      )}
    </div>
  );
}
