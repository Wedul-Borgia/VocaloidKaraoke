import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronLeft,
  MessagesSquare,
  Sparkles,
  X,
} from "lucide-react";
import type { Line } from "../../domain/types";
import { clock } from "../../domain/model";
import { versionAdvice } from "./advice";
export type HomeActions = {
  lines: Line[];
  cue?: Line;
  read: (l: Line) => void;
  progress: () => void;
};
export function HomeDialogue({
  name,
  hint,
  onDaily,
  hide,
  home,
  react,
}: {
  name: string;
  hint: { text: string; start: boolean };
  onDaily: () => void;
  hide: () => void;
  home: HomeActions;
  react: () => void;
}) {
  const [topic, ask] = useState<"today" | "line" | "progress">("today");
  const { lines, cue } = home;
  const advice = useMemo(() => versionAdvice(lines, cue), [lines, cue]);
  const target = advice.focus;
  const reply =
    topic === "today"
      ? hint.text
      : topic === "progress"
        ? advice.progress
        : target
          ? advice.hard
            ? "从卡住的这句开始吧。"
            : "先听原句，再拆开听难词。"
          : "添加日文歌词后，我就能帮你选句了。";
  return (
    <aside className="companionHint" aria-label="练习提示">
      <button className="dismissHint" aria-label="隐藏练习提示" onClick={hide}>
        <X />
      </button>
      <strong>
        <Sparkles />
        {name}
      </strong>
      <div aria-live="polite">
        <p>{reply}</p>
        {topic === "line" && target && (
          <span lang="ja" className="hintLyric" title={target.jp}>
            {clock(target.a)}　{target.jp}
          </span>
        )}
      </div>
      {topic === "today" && hint.start && (
        <button className="startHint" onClick={onDaily}>
          一起复习
          <ArrowRight />
        </button>
      )}
      {topic === "line" && target && (
        <button className="startHint" onClick={() => home.read(target)}>
          带我精读
          <ArrowRight />
        </button>
      )}
      {topic === "progress" && lines.length > 0 && (
        <button className="startHint" onClick={home.progress}>
          查看进度
          <ArrowRight />
        </button>
      )}
      <div className="hintTopics">
        {topic === "today" ? (
          <>
            <button
              onClick={() => {
                ask("line");
                react();
              }}
            >
              <MessagesSquare />
              练哪句
            </button>
            <button
              onClick={() => {
                ask("progress");
                react();
              }}
            >
              进度如何
            </button>
          </>
        ) : (
          <button onClick={() => ask("today")}>
            <ChevronLeft />
            今日建议
          </button>
        )}
      </div>
    </aside>
  );
}
