import { AudioLines } from "lucide-react";
import { useEffect, useRef } from "react";
import { liveSeconds } from "./livePitch";

import { note, semitone, nearestCents } from "../../domain/pitch";

export function LivePitch({ hz }: { hz?: Float32Array | null }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
  }, []);
  const current = hz?.at(-1);
  let low = Infinity,
    high = -Infinity;
  for (const f of hz ?? []) {
    if (!f) continue;
    const key = semitone(f);
    low = Math.min(low, key);
    high = Math.max(high, key);
  }
  const mid = Number.isFinite(low) ? Math.round((low + high) / 2) : 69;
  const span = Math.max(3, Math.ceil(high - mid), Math.ceil(mid - low));
  const y = (key: number) => 50 - ((key - mid) * 40) / span;
  let path = "";
  if (hz)
    for (let i = 0; i < hz.length; i++) {
      if (!hz[i]) continue;
      path +=
        (hz[i - 1] ? "L" : "M") +
        ((1000 * i) / (hz.length - 1)).toFixed(1) +
        " " +
        y(semitone(hz[i])).toFixed(1);
    }
  return (
    <section
      className="livePitch takeTracks"
      ref={panel}
      aria-label="实时音高曲线"
    >
      <div className="livePitchHeader">
        <AudioLines size={17} />
        实时音高
        <small>最近 {liveSeconds} 秒</small>
        {current ? (
          <strong>
            {note(semitone(current))} <span>{Math.round(current)} Hz</span>
          </strong>
        ) : (
          <small>
            {hz === null ? "仅录音" : hz ? "暂无稳定音高" : "等待开唱"}
          </small>
        )}
      </div>
      <div className="liveTuner" aria-label="与最近音名的距离">
        <span>−50</span>
        <div>{!!current && <i style={{left: nearestCents(current) + 50 + "%"}} />}</div>
        <span>+50</span>
        <span>{current ? (nearestCents(current) > 0 ? "+" : "") + nearestCents(current) : "—"} 音分</span>
      </div>
      <div className="livePitchPlot" aria-hidden="true">
        {[mid + span, mid, mid - span].map((key) => (
          <span key={key} style={{ top: y(key) + "%" }}>
            {note(key)}
          </span>
        ))}
        <svg preserveAspectRatio="none" viewBox="0 0 1000 100">
          <path d={path} vectorEffect="non-scaling-stroke" />
        </svg>
        {current ? <i style={{ top: y(semitone(current)) + "%" }} /> : null}
        {!path && (
          <small>
            {hz === null
              ? "检测不可用，录音仍在继续"
              : hz
                ? "停顿或音高不清时留白"
                : "开唱后显示麦克风音高"}
          </small>
        )}
      </div>
    </section>
  );
}
