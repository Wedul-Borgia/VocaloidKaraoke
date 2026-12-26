import {
  createContext,
  useState,
  useEffect,
  useContext,
  useRef,
  type ReactNode,
} from "react";

import { AudioWaveform } from "lucide-react";

const audio = createContext<{
  buffer?: AudioBuffer;
  busy: boolean;
  label: string;
  remove: () => void;
  read: (file: File) => Promise<void>;
} | null>(null);

export function useLocalAudio() {
  return useContext(audio)!;
}
export function LocalAudio({ children }: { children: ReactNode }) {
  const [buffer, load] = useState<AudioBuffer>();
  const [label, say] = useState("");
  const [busy, setBusy] = useState(false);
  async function read(f: File) {
    load(undefined);
    setBusy(true);
    say("正在解码…");
    try {
      const context = new OfflineAudioContext(1, 1, 12000);
      load(await context.decodeAudioData(await f.arrayBuffer()));
      say(f.name);
    } catch {
      say("无法解码，请选择浏览器支持的音频。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <audio.Provider
      value={{
        buffer,
        busy,
        label,
        read,
        remove: () => {
          load(undefined);
          say("");
        },
      }}
    >
      {children}
    </audio.Provider>
  );
}
export function AudioSource() {
  const { buffer, label, busy, read, remove } = useLocalAudio();
  return (
    <details className="audioSource">
      <summary>
        <AudioWaveform />
        {buffer ? "本地波形 · " + label : "载入本地波形（可选）"}
      </summary>
      <small>
        选择与视频时间一致的音频以显示波形。音频只在当前页面解码，不上传、不保存。
      </small>
      <input
        type="file"
        aria-label="选择波形音频"
        accept="audio/*"
        disabled={busy}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) await read(f);
        }}
      />
      {buffer ? (
        <button onClick={remove}>移除波形</button>
      ) : (
        <small>{label}</small>
      )}
    </details>
  );
}

export function Wave({
  resolution = 600,
  label = "选词波形",
  start,
  length,
  times,
  index,
  move,
}: {
  start: number;
  length: number;
  resolution?: number;
  label?: string;
  times: number[];
  index: number;
  move: (n: number) => void;
}) {
  const { buffer } = useLocalAudio();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx || !buffer) return;
    const data = buffer.getChannelData(0),
      hz = buffer.sampleRate / 1000;
    ctx.clearRect(0, 0, resolution, 96);
    ctx.fillStyle = "#3c8794";
    for (let x = 0; x < resolution; x++) {
      let peak = 0;
      const to = Math.min(
        data.length,
        Math.floor((start + (length * (x + 1)) / resolution) * hz),
      );
      for (
        let j = Math.floor((start + (length * x) / resolution) * hz);
        j < to;
        j++
      )
        peak = Math.max(peak, Math.abs(data[j]));
      ctx.fillRect(x, 48 - peak * 48, 1, Math.max(1, peak * 96));
    }
    times.forEach((t, i) => {
      ctx.fillStyle = i === index ? "#ff94ad" : "#bafbf4";
      ctx.fillRect((resolution * t) / length - 1, 0, 3, 96);
    });
  }, [buffer, start, length, index, times, resolution]);
  if (!buffer) return null;
  if (start >= buffer.duration * 1000)
    return <small>当前词超过音频时长。</small>;
  return (
    <canvas
      ref={ref}
      aria-label={label}
      width={resolution}
      height={96}
      style={{ width: "100%", touchAction: "none", cursor: "ew-resize" }}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(
          Math.round(
            (length * e.nativeEvent.offsetX) / e.currentTarget.clientWidth,
          ),
        );
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId))
          move(
            Math.round(
              (length * e.nativeEvent.offsetX) / e.currentTarget.clientWidth,
            ),
          );
      }}
    />
  );
}
