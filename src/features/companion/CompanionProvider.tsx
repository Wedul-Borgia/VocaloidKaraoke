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
  frame: (now: number) => VocalFrame;
  toggle?: () => void;
  feedback?: Feedback;
};
type Stage = Performance | "hidden" | null;
const Layer = createContext<{
  size: number;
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
  const canvas = useRef<HTMLCanvasElement>(null);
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
  const context = useMemo(() => ({ size, trigger, setStage }), [size, trigger]);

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
    if (feedback?.celebrate) trigger("脸红");
  }, [feedback, trigger]);

  return (
    <Layer.Provider value={context}>
      {children}
      {active && (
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
          style={drag.style}
        >
          <canvas
            ref={canvas}
            key={model.token + limit}
            data-watermark={marked}
            data-ready={!!size}
            data-mini={mini}
            aria-label={singing ? "Live2D 伴唱" : "Live2D 练歌伴侣"}
            {...(singing
              ? { role: "img" }
              : {
                  ...drag.handlers,
                  role: available.length ? "button" : undefined,
                  tabIndex: available.length ? 0 : undefined,
                  title: available.length
                    ? "拖动调整位置，点击切换动作"
                    : "拖动调整位置",
                  onClick: () => trigger(available[index.current]),
                  onKeyDown: (e: React.KeyboardEvent<HTMLCanvasElement>) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (!e.repeat) e.currentTarget.click();
                    }
                  },
                })}
          />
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
        </div>
      )}
    </Layer.Provider>
  );
}
