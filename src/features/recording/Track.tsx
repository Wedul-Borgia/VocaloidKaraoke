import { useMemo } from "react";
import { Pause, Play } from "lucide-react";
import { envelope, type Mark } from "../../domain/recording";
export function Track({
  label,
  buffer,
  start,
  length,
  position,
  active,
  disabled,
  play,
  seek,
  empty,
  marks = [],
}: {
  label: string;
  buffer?: AudioBuffer;
  start: number;
  length: number;
  position: number;
  active: boolean;
  disabled: boolean;
  play: () => void;
  seek: (at: number) => void;
  empty: string;
  marks?: Mark[];
}) {
  const path = useMemo(() => {
    if (!buffer) return;
    const peaks = envelope(
      buffer.getChannelData(0),
      buffer.sampleRate,
      start,
      length,
    );
    const max = Math.max(0.01, ...peaks);
    return peaks
      .map((x, i) => {
        const h = Math.max(1, 25 * Math.sqrt(x / max));
        return "M" + (2 + i * 4) + " " + (28 - h) + "v" + h * 2;
      })
      .join("");
  }, [buffer, start, length]);
  return (
    <div className="takeTrack" data-active={active}>
      <button
        aria-label={(active ? "暂停" : "播放") + label}
        onClick={play}
        disabled={disabled}
      >
        {active ? <Pause /> : <Play />}
        {label}
      </button>
      <div className="takeWave">
        {path ? (
          <svg
            aria-hidden="true"
            viewBox="0 0 960 56"
            preserveAspectRatio="none"
          >
            <path d={path} />
          </svg>
        ) : (
          <small>{empty}</small>
        )}
        {marks.map((m, i) => (
          <i key={i} style={{ left: (100 * m.at) / length + "%" }} />
        ))}
        <b style={{ left: Math.min(100, (100 * position) / length) + "%" }} />
        <input
          type="range"
          min={0}
          max={length}
          value={Math.round(position)}
          disabled={disabled}
          aria-label={label + "定位"}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
    </div>
  );
}
