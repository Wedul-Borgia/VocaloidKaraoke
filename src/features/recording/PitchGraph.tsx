import { useMemo } from "react";
import {
  centre,
  cents,
  hop,
  type PitchTrack,
  type PitchIssue,
} from "../../domain/pitch";
export function PitchGraph({
  previous,
  track,
  reference,
  position,
  start,
  length,
  seek,
  issues,
}: {
  previous?: PitchTrack;
  track: PitchTrack;
  reference?: PitchTrack;
  position: number;
  start: number;
  length: number;
  seek?: (ms: number) => void;
  issues?: PitchIssue[];
}) {
  const graph = useMemo(() => {
    const left = Math.floor(start / hop),
      right = Math.ceil((start + length) / hop);
    let lo = Infinity,
      hi = -Infinity;
    for (const data of [track, reference, previous])
      if (data)
        for (let i = left; i < Math.min(data.hz.length, right); i++) {
          const f = data.hz[i];
          if (f) {
            lo = Math.min(lo, f);
            hi = Math.max(hi, f);
          }
        }
    if (!hi || lo > hi) {
      lo = 110;
      hi = 440;
    }
    const mid = (Math.log2(lo) + Math.log2(hi)) / 2;
    const span = Math.max(0.5, Math.log2(hi / lo) + 0.2);
    function path(data: PitchTrack) {
      let d = "",
        prev = 0;
      const step = Math.max(1, Math.floor((right - left) / 1800));
      for (let i = left; i < Math.min(right, data.hz.length); i += step) {
        const f = data.hz[i];
        if (!f) {
          prev = 0;
          continue;
        }
        const x = (1000 * (centre(i) - start)) / length,
          y = 100 * (0.5 - (Math.log2(f) - mid) / span);
        d +=
          (prev && Math.abs(cents(f, prev)) < 450 ? "L" : "M") +
          x.toFixed(2) +
          " " +
          y.toFixed(2);
        prev = f;
      }
      return d;
    }
    return {
      voice: path(track),
      previous: previous && path(previous),
      ref: reference && path(reference),
      labels: [0.1, 0.5, 0.9].map((t) =>
        Math.round(2 ** (mid + (0.5 - t) * span)),
      ),
    };
  }, [track, reference, previous, start, length]);
  return (
    <div className="pitchGraph">
      {graph.labels.map((n, i) => (
        <span key={i} style={{ top: 10 + i * 40 + "%" }}>
          {n}
        </span>
      ))}
      <div>
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {issues?.map((issue) => (
            <rect
              key={issue.start}
              x={(1000 * (issue.start - start)) / length}
              y="0"
              width={(1000 * (issue.end - issue.start)) / length}
              height="100"
              fill={issue.mean > 0 ? "#ff8e9222" : "#76aaff22"}
            />
          ))}
          {graph.previous && (
            <path className="pitchPrevious" d={graph.previous} />
          )}
          {graph.ref && <path className="pitchReference" d={graph.ref} />}
          <path d={graph.voice} />
        </svg>
        <i style={{ left: (100 * (position - start)) / length + "%" }} />
        {seek && (
          <input
            type="range"
            aria-label="音高曲线定位"
            min={start}
            max={start + length}
            step={hop}
            value={position}
            onChange={(e) => seek(+e.target.value)}
          />
        )}
      </div>
    </div>
  );
}
