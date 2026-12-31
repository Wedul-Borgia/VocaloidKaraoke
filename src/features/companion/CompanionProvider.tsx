import { createPortal } from "react-dom";
import { useVoice } from "./useVoice";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAvatar } from "./useAvatar";
import { useCompanion, useDesktop } from "./useCompanion";
import { useCompanionDrag } from "./drag";
import { FeedbackBubble, type Feedback } from "./Feedback";
import { reactions, type Reaction } from "./local";
import type { VocalFrame } from "./performance";
import "./companion.css";
import "./stage.css";

type Performance = {
  target?: HTMLElement;
  frame: (now: number) => VocalFrame;
  toggle?: () => void;
  feedback?: Feedback;
};
type Stage = Performance | "hidden" | null;
const Layer = createContext<{
  size: number;
  play: (value: string) => void;
  voice: ReturnType<typeof useVoice>;
  motionError: boolean;
  trigger: (action: Reaction) => void;
  setStage: (stage: Stage) => void;
} | null>(null);

export function useCompanionLayer() {
  const layer = useContext(Layer);
  if (!layer) throw new Error("Missing CompanionProvider");
  return layer;
}

export function HideCompanion() {
  const { setStage } = useCompanionLayer();
  useLayoutEffect(() => {
    setStage("hidden");
    return () => setStage(null);
  }, [setStage]);
  return null;
}

// The header and this canvas outlive the keyed page. Only a new model or
// texture resolution needs a new WebGL context.
export function CompanionProvider({ children }: { children: ReactNode }) {
  const wide = useDesktop();
  const { model, prefs, preferences, failed } = useCompanion(wide);
  const { hidden, marked, mini, limit } = prefs;
  const active = wide && model && !hidden;
  const [stage, setStage] = useState<Stage>(null);
  const singing = stage === "hidden" ? null : stage;
  // Keep the portal container stable so fullscreen changes preserve WebGL and textures.
  const [host] = useState(() => typeof document === "undefined" ? null : document.createElement("div"));
  const target = singing?.target;
  useLayoutEffect(() => {
    if (!host || !active) return;
    host.className = "partnerHost";
    (target ?? document.body).append(host);
    return () => host.remove();
  }, [host, target, active]);
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--partner-height", "min(" + prefs.height + "dvh, 100vw)");
    return () => { root.style.removeProperty("--partner-height"); };
  }, [prefs.height]);
  const actor = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = actor.current;
    if (!element) return;
    function zoom(event: WheelEvent) {
      if (event.ctrlKey || !event.deltaY) return;
      event.preventDefault();
      preferences({ height: Math.max(20, Math.min(80, prefs.height - Math.sign(event.deltaY) * 5)) });
    }
    element.addEventListener("wheel", zoom, { passive: false });
    return () => element.removeEventListener("wheel", zoom);
  }, [active, prefs.height, preferences]);
  const voice = useVoice(canvas, active && stage !== "hidden" ? model.token + limit : undefined);
  const [motionError, setMotionError] = useState(false);
  useLayoutEffect(() => {
    const node = canvas.current;
    setMotionError(false);
    const report = () => setMotionError(true);
    node?.addEventListener("motion-error", report);
    return () => node?.removeEventListener("motion-error", report);
  }, [active, limit]);
  const [size, setSize] = useState(0);
  const drag = useCompanionDrag(prefs.dock, prefs.position, (position) =>
    preferences({ position, dock: null }),
  );
  const index = useRef(0);
  const available = useMemo(
    () => reactions.filter((key) => model?.expressions[key]),
    [model],
  );
  useLayoutEffect(() => {
    index.current = 0;
  }, [model]);
  const trigger = useCallback(
    (action: Reaction) => {
      if (!action || !available.length || !size) return;
      index.current = (available.indexOf(action) + 1) % available.length;
      canvas.current?.dispatchEvent(
        new CustomEvent("companion-reaction", { detail: action }),
      );
    },
    [available, size],
  );
  const play = useCallback((value: string) => {
    setMotionError(false);
    if (value.startsWith("motion:")) {
      canvas.current?.dispatchEvent(new CustomEvent("local-motion", {detail: Number(value.slice(7))}));
    } else if (available.includes(value as Reaction)) trigger(value as Reaction);
  }, [available, trigger]);
  const canClick = available.length > 0 || !!prefs.clickAction;
  const context = useMemo(() => ({ size, trigger, setStage, play, voice, motionError }),
    [size, trigger, play, voice.status, voice.toggle, motionError]);

  useAvatar(
    canvas,
    active ? model : null,
    limit,
    setSize,
    failed,
    singing?.frame,
  );
  const feedback = singing?.feedback;
  useLayoutEffect(() => {
    if (feedback?.celebrate) play(prefs.rewardAction || "脸红");
  }, [feedback, play, prefs.rewardAction]);

  return (
    <Layer.Provider value={context}>
      {children}
      {active && host && createPortal(
        <div
          className={
            singing
              ? "stagePartner floatingPartner"
              : "companionStage floatingPartner"
          }
          hidden={stage === "hidden"}
          data-side={drag.position.x < 0.5 ? "left" : "right"}
          data-default={!prefs.position && !prefs.dock}
          data-moved-left={drag.position.x < 0.5}
          data-near-hint={drag.position.x > 0.42 && drag.position.x < 0.76}
          data-dragging={drag.dragging}
          ref={actor}
          style={drag.style}
        >
          <canvas
            ref={canvas}
            style={size ? {opacity: prefs.opacity / 100} : undefined}
            key={model.token + limit}
            data-watermark={marked}
            data-ready={!!size}
            data-rhythm={prefs.rhythm}
            data-mini={mini}
            aria-label={singing ? "Live2D 伴唱" : "Live2D 练歌伴侣"}
            {...(singing
              ? { role: "img" }
              : {
                  ...drag.handlers,
                  role: canClick ? "button" : undefined,
                  tabIndex: canClick ? 0 : undefined,
                  title: canClick
                    ? "拖动调整位置，点击切换动作"
                    : "拖动调整位置",
                  onClick: () => play(prefs.clickAction || available[index.current] || ""),
                  onKeyDown: (e: React.KeyboardEvent<HTMLCanvasElement>) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (!e.repeat) e.currentTarget.click();
                    }
                  },
                })}
          />
          {voice.status === "on" && (
            <button className="voiceStop" onClick={voice.toggle} title="停止麦克风口型">麦克风开启 · 停止</button>
          )}
          {!size && <span role="status">正在加载伴侣…</span>}
          {singing && !!size && (
            <button
              className="stageDrag"
              {...drag.handlers}
              title={
                singing.toggle ? "按住拖动，单击播放或暂停" : "拖动调整位置"
              }
              aria-label={
                singing.toggle ? "拖动伴侣，单击播放或暂停" : "拖动伴侣"
              }
              onClick={singing.toggle}
            />
          )}
          {feedback && (
            <FeedbackBubble
              name={model.name}
              feedback={feedback}
              side={drag.position.x < 0.5 ? "left" : "right"}
            />
          )}
        </div>, host
      )}
    </Layer.Provider>
  );
}
