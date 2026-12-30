import { useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw, SlidersHorizontal, Square } from "lucide-react";
import { Modal } from "../../components/Modal";
import { clock } from "../../domain/model";
import { envelope } from "../../domain/recording";
import {
  clampShift,
  previewSpan,
  shiftBounds,
  shiftLabel,
} from "../../domain/calibration";

function Wave({
  buffer,
  start,
  length,
  shift = 0,
}: {
  buffer: AudioBuffer;
  start: number;
  length: number;
  shift?: number;
}) {
  const path = useMemo(() => {
    const peaks = envelope(
      buffer.getChannelData(0),
      buffer.sampleRate,
      start - shift,
      length,
      360,
    );
    const max = Math.max(0.01, ...peaks);
    return peaks
      .map((v, i) => {
        const h = 29 * Math.sqrt(v / max);
        return v ? "M" + (2 * i + 1) + " " + (32 - h) + "v" + 2 * h : "";
      })
      .join("");
  }, [buffer, start, length, shift]);
  return (
    <svg viewBox="0 0 720 64" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

type Props = {
  raw: AudioBuffer;
  reference?: AudioBuffer;
  songStart: number;
  duration: number;
  position: number;
  initial: number;
  apply: (ms: number) => void;
  close: () => void;
};
export function Calibration({
  raw,
  reference,
  songStart,
  duration,
  position,
  initial,
  apply,
  close,
}: Props) {
  const rawMs = raw.duration * 1000;
  const { min, max } = shiftBounds(rawMs, duration);
  const [shift, setShift] = useState(initial);
  const end = Math.min(duration, Math.round(rawMs) + max);
  const length = Math.min(5000, end);
  const [start, setStart] = useState(
    Math.min(end - length, Math.max(0, Math.round(position - length / 2))),
  );
  const drag = useRef<{ x: number; ms: number } | null>(null);
  const context = useRef<AudioContext | null>(null);
  const [playing, setPlaying] = useState<"before" | "after">();
  const [error, setError] = useState("");
  const [head, setHead] = useState(0);
  const timer = useRef<number | undefined>(undefined);
  const hasRef = reference && reference.duration * 1000 > songStart + start;
  function stop() {
    clearInterval(timer.current);
    void context.current?.close();
    context.current = null;
    setPlaying(undefined);
    setHead(0);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  function adjust(ms: number) {
    if (context.current) stop();
    setShift(clampShift(ms, rawMs, duration));
  }
  async function listen(which: "before" | "after") {
    stop();
    setError("");
    if (playing === which) return;
    try {
      const ctx = new AudioContext();
      context.current = ctx;
      setPlaying(which);
      await ctx.resume();
      if (context.current !== ctx) return;
      const origin = ctx.currentTime + 0.02;
      const gain = ctx.createGain();
      gain.gain.value = hasRef ? 0.48 : 1;
      gain.connect(ctx.destination);
      function schedule(buffer: AudioBuffer, base: number, ms: number) {
        const part = previewSpan(
          start,
          length,
          ms,
          buffer.duration * 1000 - base,
        );
        if (!part.length) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(gain);
        source.start(
          origin + part.delay / 1000,
          (base + part.offset) / 1000,
          part.length / 1000,
        );
      }
      if (hasRef && reference) schedule(reference, songStart, 0);
      schedule(raw, 0, which === "after" ? shift : 0);
      timer.current = window.setInterval(() => {
        const ms = (ctx.currentTime - origin) * 1000;
        if (ms >= length) stop();
        else setHead(Math.max(0, ms));
      }, 40);
    } catch {
      stop();
      setError("无法试听，请检查音频设备。");
    }
  }
  const value = shiftLabel(shift);
  return (
    <Modal
      title="录音延迟校准"
      icon={SlidersHorizontal}
      className="recordCalibration"
      close={close}
      closeLabel="关闭录音校准"
    >
      <div className="calBody">
        <div className="calTiming">
          <strong>{value}</strong>
          <small>
            {clock(start, true)} – {clock(start + length, true)}
          </small>
        </div>
        <div className="calWaves">
          <div>
            <span>原唱</span>
            {hasRef && reference ? (
              <Wave
                buffer={reference}
                start={songStart + start}
                length={length}
              />
            ) : (
              <small>选择本地原唱后可对齐双轨</small>
            )}
          </div>
          <div
            className="calDrag"
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, ms: shift };
            }}
            onPointerMove={(e) => {
              if (
                drag.current &&
                e.currentTarget.hasPointerCapture(e.pointerId)
              )
                adjust(
                  drag.current.ms +
                    ((e.clientX - drag.current.x) * length) /
                      e.currentTarget.clientWidth,
                );
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <span>录音 · 左右拖动</span>
            <Wave buffer={raw} start={start} length={length} shift={shift} />
          </div>
          {playing && <i style={{ left: (100 * head) / length + "%" }} />}
        </div>
        {end > length && (
          <label>
            试听位置
            <input
              aria-label="校准试听位置"
              type="range"
              min={0}
              max={end - length}
              value={start}
              onChange={(e) => {
                stop();
                setStart(+e.target.value);
              }}
            />
          </label>
        )}
        <small>
          声音落后就向左拖，抢先就向右拖。
          {hasRef ? "试听时原唱与录音同时播放。" : "当前仅试听录音。"}
        </small>
        <input
          aria-label="录音时间偏移"
          aria-valuetext={value}
          type="range"
          min={min}
          max={max}
          step={10}
          value={shift}
          onChange={(e) => adjust(+e.target.value)}
        />
        <div className="calRow">
          <button disabled={shift <= min} onClick={() => adjust(shift - 10)}>
            提前 10 ms
          </button>
          <button onClick={() => adjust(0)}>
            <RotateCcw />
            重置
          </button>
          <button disabled={shift >= max} onClick={() => adjust(shift + 10)}>
            延后 10 ms
          </button>
        </div>
        <div className="calRow">
          {(["before", "after"] as const).map((k) => (
            <button
              key={k}
              aria-pressed={playing === k}
              onClick={() => listen(k)}
            >
              {playing === k ? <Square /> : <Play />}
              {playing === k ? "停止" : ""}
              {k === "before" ? "校准前" : "校准后"}试听
            </button>
          ))}
        </div>
        {error && <div role="alert">{error}</div>}
        <small>
          仅影响这份录音的回听和分析，超出片段的部分不播放。原始 WAV
          和歌词时间保持不变。
        </small>
      </div>
      <div className="modalActions">
        <button onClick={close}>取消</button>
        <button className="primary" onClick={() => apply(shift)}>
          应用校准
        </button>
      </div>
    </Modal>
  );
}
