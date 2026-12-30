import { alignedVoice } from "./alignedVoice";
import { useMemo, useEffect, useRef, useState } from "react";
import type { Control } from "../player/player";
import type { Range, Take } from "../../domain/recording";
import { captureVoice, type Tick } from "./capture";

type Side = "source" | "voice" | "before";
export function useComparison(
  controller: { current: Control | null },
  take?: Take,
) {
  const context = useRef<AudioContext | null>(null);
  const node = useRef<AudioBufferSourceNode | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const capture = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const [position, move] = useState(0);
  const [active, setActive] = useState<Side>();
  const [recording, setRecording] = useState<Tick | null>();
  const [issue, report] = useState("");
  const [rawVoice, setVoice] = useState<AudioBuffer>();
  const shift = take?.shiftMs ?? 0;
  const duration = take ? take.range.b - take.range.a : 0;
  const voice = useMemo(
    () =>
      rawVoice && shift ? alignedVoice(rawVoice, shift, duration) : rawVoice,
    [rawVoice, shift, duration],
  );
  const [reference, setReference] = useState<AudioBuffer>();
  const busy = recording !== undefined;
  function audio() {
    return (context.current ??= new AudioContext());
  }
  function pause() {
    generation.current++;
    clearInterval(timer.current);
    node.current?.stop();
    node.current = null;
    controller.current?.pause();
    setActive(undefined);
  }
  function seek(ms: number) {
    pause();
    move(ms);
  }
  function problem() {
    return controller.current?.videoSource().problem() || "";
  }
  async function play(
    side: Side,
    range: Range,
    at = position,
    until?: number,
    clip?: { buffer: AudioBuffer; loop: boolean },
  ) {
    if (capture.current) return;
    pause();
    const gen = generation.current;
    report("");
    const buffer = clip?.buffer ?? (side === "source" ? reference : voice);
    const offset = clip || side === "source" ? range.a : 0;
    const length = Math.min(
      until ?? Infinity,
      range.b - range.a,
      buffer ? buffer.duration * 1000 - offset : Infinity,
    );
    const start = at >= length - 20 ? 0 : at;
    const player = controller.current;
    try {
      let clock: () => number;
      if (buffer) {
        if (length <= 0) return report("音频没有覆盖所选范围。");
        const ctx = audio();
        await ctx.resume();
        if (gen !== generation.current) return;
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        const origin = ctx.currentTime;
        if (clip?.loop) {
          source.loop = true;
          source.loopStart = offset / 1000;
          source.loopEnd = (offset + length) / 1000;
          source.start(origin, source.loopStart);
        } else
          source.start(
            origin,
            (offset + start) / 1000,
            (length - start) / 1000,
          );
        node.current = source;
        clock = () => start + (ctx.currentTime - origin) * 1000;
      } else {
        if (side === "voice") return;
        const error = problem();
        if (error) return report(error);
        if (!player?.sample(range.a + start, range.b, false))
          return report("请先加载视频或选择本地原唱。");
        clock = () => player.read() - range.a;
      }
      move(start);
      setActive(side);
      let last = start,
        advanced = performance.now(),
        ready = !!buffer;
      timer.current = window.setInterval(() => {
        const time = clock();
        if (clip?.loop) return move(time % length);
        if (!ready && time >= start - 100 && time < start + 800) ready = true;
        if (ready && time >= length - 10)
          return seek(until === undefined ? 0 : start);
        if (ready && time > last) {
          move(time);
          last = time;
          advanced = performance.now();
        }
        if (performance.now() - advanced > 5000) {
          pause();
          report("播放未能继续，请检查音频或视频状态。");
        }
      }, 40);
    } catch {
      pause();
      report("无法播放，请检查音频设备。");
    }
  }
  async function record(range: Range, follow: boolean, live: boolean) {
    if (capture.current) return;
    if (follow && !reference && problem()) return report(problem());
    if (follow && reference && reference.duration * 1000 + 5 < range.b)
      return report("参考音频不足以覆盖所选范围，请缩短片段或清唱。");
    seek(0);
    report("");
    const session = new AbortController();
    capture.current = session;
    setRecording(null);
    try {
      const ctx = audio();
      const { samples, warning } = await captureVoice({
        context: ctx,
        live,
        range,
        signal: session.signal,
        reference: follow ? reference : undefined,
        player:
          follow && !reference ? (controller.current ?? undefined) : undefined,
        tick: (progress) => {
          setRecording(progress);
          move(Math.max(0, progress.elapsed));
        },
      });
      if (capture.current !== session) return;
      if (warning) report(warning);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.getChannelData(0).set(samples);
      setVoice(buffer);
      if (!samples.some((x) => Math.abs(x) > 0.001))
        report("几乎没有录到声音，请检查麦克风或输入音量。");
      return buffer;
    } catch (error) {
      if (!session.signal.aborted)
        report(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "未获得麦克风权限，请允许后重试。"
            : error instanceof DOMException && error.name === "NotFoundError"
              ? "找不到可用的麦克风。"
              : error instanceof Error
                ? error.message
                : "录音失败，请检查设备。",
        );
    } finally {
      if (capture.current === session) {
        capture.current = null;
        setRecording(undefined);
        move(0);
      }
    }
  }
  function stop() {
    capture.current?.abort();
    if (recording === null) {
      capture.current = null;
      setRecording(undefined);
    }
  }
  useEffect(() => {
    const interrupt = () => {
      if (document.hidden) {
        stop();
        pause();
      }
    };
    document.addEventListener("visibilitychange", interrupt);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", interrupt);
      window.removeEventListener("pagehide", stop);
      stop();
      capture.current = null;
      pause();
      void context.current?.close();
      context.current = null;
    };
  }, []);
  return {
    active,
    recording,
    busy,
    position,
    seek,
    pause,
    play,
    record,
    stop,
    voice,
    rawVoice,
    setVoice,
    reference,
    setReference,
    issue,
    report,
  };
}
