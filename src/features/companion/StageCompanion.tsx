import { useCompanionLayer } from "./CompanionProvider";
import type { Feedback } from "./Feedback";
import { useLayoutEffect, useMemo, useRef } from "react";
import type { Line } from "../../domain/types";
import { useTokens } from "../reading/Furigana";
import { useCompanion, useDesktop } from "./useCompanion";
import { interpolate, vocalFrame, vocalLine } from "./performance";

export function useStagePartner(enabled: boolean) {
  const wide = useDesktop();
  const { model, prefs, preferences, busy } = useCompanion(wide && enabled);
  if (!wide || !enabled || !model || prefs.hidden) return null;
  const side = prefs.position
    ? prefs.position.x < 0.5
      ? "left"
      : "right"
    : (prefs.dock ?? "right");
  return {
    model,
    prefs,
    preferences,
    busy,
    side: prefs.stageHidden ? ("off" as const) : side,
  };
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
              aria-pressed={
                side === "off"
                  ? partner.prefs.stageHidden
                  : !partner.prefs.stageHidden && partner.prefs.dock === side
              }
              onClick={() =>
                partner.preferences(
                  side === "off"
                    ? { stageHidden: !partner.prefs.stageHidden }
                    : { dock: side, stageHidden: false, position: null },
                )
              }
            >
              {side === "off" && partner.prefs.stageHidden
                ? "显示"
                : ["靠左", "靠右", "隐藏"][i]}
            </button>
          ))}
          {(partner.prefs.position || partner.prefs.dock) && (
            <button
              disabled={partner.busy}
              onClick={() =>
                partner.preferences({
                  dock: null,
                  stageHidden: false,
                  position: null,
                })
              }
            >
              复位
            </button>
          )}
        </div>
      </div>
      {!partner.model.expressions.唱歌 && (
        <small>
          未载入唱歌表情。若文件夹含「唱歌.exp3.json」，请在首页重新选择模型并保存为新模型。
        </small>
      )}
      {partner.model.credits && <small>{partner.model.credits}</small>}
    </section>
  );
}

type Props = {
  target?: HTMLElement;
  feedback?: Feedback;
  line?: Line;
  lyrics: Line[];
  duration: number;
  position: number;
  playing: boolean;
  rate: number;
  toggle?: () => void;
};

export function StageCompanion({
  target,
  feedback,
  line,
  lyrics,
  duration,
  position,
  playing,
  rate,
  toggle,
}: Props) {
  const { setStage } = useCompanionLayer();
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
  // Player controls close over current playback state. Publish a stable
  // callback so clock updates don't re-render the global layer.
  const toggleRef = useRef(toggle);
  useLayoutEffect(() => {
    toggleRef.current = toggle;
  }, [toggle]);
  const available = !!toggle;
  useLayoutEffect(() => {
    setStage({
      target,
      frame,
      feedback,
      toggle: available ? () => toggleRef.current?.() : undefined,
    });
    return () => setStage(null);
  }, [setStage, frame, feedback, available, target]);
  return null;
}
