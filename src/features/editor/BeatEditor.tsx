import type { Control } from "../player/player.tsx";
import { useState } from "react";
import { Wave } from "./Wave.tsx";
import { mora } from "../../domain/reading/ruby.ts";

export function BeatEditor({
  controller,
  start,
  length,
  reading,
  beats,
  mark,
}: {
  controller: { current: Control | null };
  start: number;
  length: number;
  reading: string;
  beats?: number[];
  mark: (v?: number[]) => void;
}) {
  const units = mora(reading);
  const [index, pick] = useState(0);
  const times =
    beats?.length && beats.at(-1)! < length
      ? beats
      : units
          .slice(1)
          .map((_, i) => Math.round((length * (i + 1)) / units.length));
  const min = (times[index - 1] ?? 0) + 1,
    max = (times[index + 1] ?? length) - 1;
  function move(n: number) {
    mark(
      times.map((t, i) => (i === index ? Math.max(min, Math.min(max, n)) : t)),
    );
  }
  function tap() {
    const n = Math.round((controller.current?.read() ?? 0) - start);
    if (n < min || n >= length) return;
    const next = Math.min(n, length - (times.length - index));
    mark(
      times.map((t, i) =>
        i < index ? t : i === index ? next : Math.max(t, next + i - index),
      ),
    );
    pick(Math.min(index + 1, times.length - 1));
  }
  return (
    <details
      onKeyDown={(e) => {
        if (
          e.altKey ||
          e.ctrlKey ||
          e.metaKey ||
          (e.target instanceof HTMLElement && e.target.tagName === "SUMMARY")
        )
          return;
        const k = e.key.toLowerCase();
        if (k === "a" || k === "d")
          move(times[index] + (k === "a" ? -1 : 1) * (e.shiftKey ? 100 : 10));
        else if (k === "enter") tap();
        else if (k === " ") controller.current?.toggle();
        else return;
        e.preventDefault();
      }}
    >
      <summary>
        假名分拍 · {units.join(" · ")}
        {beats ? "（已调）" : ""}
      </summary>
      <div className="tools">
        {times.map((n, i) => (
          <button
            key={i}
            className={i === index ? "active" : ""}
            onClick={() => pick(i)}
          >
            {units[i + 1]} +{n}ms
          </button>
        ))}
      </div>
      <Wave {...{ start, length, times, index, move }} />
      <input
        type="range"
        aria-label="音拍开始时间"
        min={min}
        max={max}
        value={times[index]}
        onChange={(e) => move(+e.target.value)}
      />
      <div className="tools">
        <button onClick={() => controller.current?.jump(start, false)}>
          定位词首
        </button>
        <button onClick={tap}>打点</button>
        <button onClick={() => mark(undefined)}>恢复默认分拍</button>
      </div>
      <small>
        词长 {length} ms。选中分界后用 A / D 微调 10 ms，按住 Shift 调 100
        ms。空格播放或暂停，Enter 打点。点「保存本处」生效。
      </small>
    </details>
  );
}
