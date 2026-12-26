import { useState } from "react";
import { Pencil, Volume2 } from "lucide-react";
import { time, type Line } from "../../domain/model.ts";
import { editWordRange, stamp, tracks } from "../../domain/lyrics/timeline.ts";
import { blocks } from "../../domain/reading/ruby.ts";
import type { Token } from "../../domain/reading/study.ts";

type Props = {
  line: Line;
  tokens: Token[];
  lead: number;
  duration: number;
  row: { start: number; end: number; from: number; to: number };
  listen: (start: number, end: number) => boolean;
  save: (line: Line) => void;
  pause: () => void;
};
export function WordRangeEditor({
  line,
  tokens,
  lead,
  duration,
  row,
  listen,
  save,
  pause,
}: Props) {
  const [editing, open] = useState(false);
  const [draft, set] = useState(["", ""]);
  const [message, notify] = useState("");
  function update(i: number, value: string) {
    set(draft.map((s, j) => (i === j ? value : s)));
    notify("");
  }
  function step(i: number, ms: number) {
    try {
      update(i, stamp(Math.max(0, time(draft[i]) + ms)));
    } catch {
      notify("请先填写有效时间。");
    }
  }
  function run(commit: boolean) {
    try {
      const [start, end] = draft.map(time);
      if (duration && end > duration) throw Error("终点超出视频时长。");
      const track = tracks(
        line,
        blocks(line, tokens),
        duration ? duration + lead : 0,
      );
      const next = editWordRange(
        track,
        row.from,
        row.to,
        start + lead,
        end + lead,
      );
      if (commit) {
        pause();
        save(next);
        open(false);
        notify("已更新逐字时间轴");
      } else
        notify(
          listen(start, end) ? "" : "请先加载视频，B 站需连接播放器扩展。",
        );
    } catch (e) {
      notify((e as Error).message);
    }
  }
  if (!editing)
    return (
      <div className="rangeLink">
        <button
          className="link"
          onClick={() => {
            pause();
            set([stamp(row.start), stamp(row.end)]);
            notify("");
            open(true);
          }}
        >
          <Pencil size={14} />
          编辑范围
        </button>
        <small role="status">{message}</small>
      </div>
    );
  return (
    <div className="wordRange">
      <b>调整试听范围</b>
      {["起点", "终点"].map((name, i) => (
        <div className="rangeFields" key={name}>
          <label htmlFor={"sample-" + i}>{name}</label>
          <input
            id={"sample-" + i}
            aria-label={"试听" + name}
            value={draft[i]}
            onChange={(e) => update(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                step(i, e.key === "ArrowUp" ? 50 : -50);
              }
            }}
          />
          {[-50, 50].map((n) => (
            <button
              key={n}
              aria-label={name + (n < 0 ? "提前" : "延后") + " 50 ms"}
              onClick={() => step(i, n)}
            >
              {n > 0 ? "+50" : "−50"}
            </button>
          ))}
        </div>
      ))}
      <small>
        按视频时间填写，微调单位为毫秒。保存会更新逐字打点，相邻字共用分界点。
        {lead !== 0 && "已计入歌词校准。"}
      </small>
      {message && <small role="alert">{message}</small>}
      <div className="readActions">
        <button onClick={() => run(false)}>
          <Volume2 size={14} />
          试听新范围
        </button>
        <button className="primary" onClick={() => run(true)}>
          保存范围
        </button>
        <button
          onClick={() => {
            pause();
            open(false);
            notify("");
          }}
        >
          取消
        </button>
      </div>
    </div>
  );
}
