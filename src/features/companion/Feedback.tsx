import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { clock } from "../../domain/model";
import { useCompanion, useDesktop } from "./useCompanion";
import type { Response } from "./advice";
export type Feedback = Response & {
  at: number;
  run: () => void;
  split?: () => void;
  dismiss: () => void;
};
export function FeedbackBubble({
  name,
  feedback,
  side,
}: {
  name: string;
  feedback: Feedback;
  side: "left" | "right" | "off";
}) {
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const { dismiss, action } = feedback;
  useEffect(() => {
    if (hover || focused) return;
    const timer = window.setTimeout(dismiss, 7000);
    return () => clearTimeout(timer);
  }, [hover, focused, feedback, dismiss]);
  return (
    <aside
      className="partnerFeedback"
      aria-label="练习反馈"
      data-side={side}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          dismiss();
        }
      }}
    >
      <button
        className="dismissHint"
        aria-label="关闭练习反馈"
        onClick={dismiss}
      >
        <X />
      </button>
      <strong>
        <Sparkles />
        {name} · {clock(feedback.at)}
      </strong>
      <p role="status">{feedback.text}</p>
      {feedback.split && (
        <button className="startHint" onClick={feedback.split}>
          <Sparkles />
          拆开练习
        </button>
      )}
      {action !== "none" && (
        <button className="startHint" onClick={feedback.run}>
          {
            { read: "精读这句", repeat: "再唱一次", next: "接着唱下一句" }[
              action
            ]
          }
        </button>
      )}
    </aside>
  );
}

export function RoundFeedback({ children }: { children: string }) {
  const wide = useDesktop();
  const { model, prefs } = useCompanion(wide);
  return wide && model && !prefs.hidden && prefs.feedback !== false ? (
    <div className="roundFeedback" role="status">
      <strong>
        <Sparkles />
        {model.name}
      </strong>
      {children}
    </div>
  ) : null;
}
