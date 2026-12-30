import { createLivePitch } from "./livePitch";
import type { Range } from "../../domain/recording";
import type { Control } from "../player/player";

export type Tick = {
  elapsed: number;
  level: number;
  waiting?: boolean;
  pitch?: Float32Array | null;
};
type Options = {
  context: AudioContext;
  signal: AbortSignal;
  range: Range;
  reference?: AudioBuffer;
  player?: Control;
  live: boolean;
  tick: (progress: Tick) => void;
};
const loaded = new WeakSet<AudioContext>();
export function requestMic() {
  return navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    video: false,
  });
}
export async function captureVoice({
  context,
  signal,
  range,
  reference,
  player,
  live,
  tick,
}: Options) {
  if (!navigator.mediaDevices?.getUserMedia || !context.audioWorklet)
    throw Error("当前环境无法录音，请使用本机地址和支持录音的浏览器。");
  const rate = context.sampleRate;
  const length = Math.ceil(((range.b - range.a) * rate) / 1000);
  await context.resume();
  signal.throwIfAborted();
  const media = await requestMic();
  const release = () => media.getTracks().forEach((track) => track.stop());
  signal.addEventListener("abort", release, { once: true });
  let mic: MediaStreamAudioSourceNode | undefined,
    processor: AudioWorkletNode | undefined,
    backing: AudioBufferSourceNode | undefined;
  let timer: number | undefined;
  let monitor: ReturnType<typeof createLivePitch> | undefined;
  let startedPlayer = false;
  try {
    signal.throwIfAborted();

    if (context.state !== "running")
      throw Error("音频设备未就绪，请重新开始。");
    if (!loaded.has(context)) {
      await context.audioWorklet.addModule("/tab-audio.js");
      loaded.add(context);
    }
    signal.throwIfAborted();
    const track = media.getAudioTracks()[0];
    if (!track || track.readyState === "ended") throw Error("未连接麦克风。");
    mic = context.createMediaStreamSource(media);
    // The shared processor emits PCM with the audio clock's frame number.
    // Its output is silent. The backing source never enters the microphone graph.
    const sink = new AudioWorkletNode(context, "uta-tab-audio", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    processor = sink;
    mic.connect(sink).connect(context.destination);
    if (live) monitor = createLivePitch(rate);
    let startFrame = Math.ceil((context.currentTime + 3) * rate);
    if (reference) {
      backing = context.createBufferSource();
      backing.buffer = reference;
      backing.connect(context.destination);
      backing.start(
        startFrame / rate,
        range.a / 1000,
        (range.b - range.a) / 1000,
      );
    }
    return await new Promise<{ samples: Float32Array; warning: string }>(
      (resolve, reject) => {
        const chunks: Float32Array[] = [];
        // Keep the microphone frames between requesting playback and the first
        // provider clock update so the opening syllable isn't replaced by silence.
        const pending: Float32Array[] = [];
        let size = 0,
          lastTick = 0,
          lastSignal = performance.now(),
          requested = 0,
          aligned = !player,
          finished = false;
        function finish(warning = "") {
          if (finished) return;
          finished = true;
          if (!size) {
            reject(Error(warning || "录音时间太短。"));
            return;
          }
          const samples = new Float32Array(size);
          let i = 0;
          for (const chunk of chunks) {
            samples.set(chunk, i);
            i += chunk.length;
          }
          resolve({ samples, warning });
        }
        signal.addEventListener("abort", () => finish(), { once: true });
        track.onended = () => finish("麦克风已断开。");
        sink.onprocessorerror = () => finish("录音处理已中断。");
        timer = window.setInterval(() => {
          if (performance.now() - lastSignal > 2500)
            finish("麦克风没有返回数据，请检查输入设备。");
        }, 500);
        sink.port.onmessage = ({
          data,
        }: {
          data: { frame: number; pcm: Float32Array };
        }) => {
          if (finished) return;
          const { frame, pcm } = data;
          const now = performance.now();
          lastSignal = now;
          if (player && !aligned && frame >= startFrame) {
            if (!requested) {
              requested = now;
              if (!player.startAt(range.a)) return finish("播放器未就绪。");
              startedPlayer = true;
            }
            const delta = player.read() - range.a;
            if (delta > 0 && delta < Math.min(600, range.b - range.a)) {
              const lag = Math.min(
                pending.length * pcm.length,
                Math.round((delta * rate) / 1000),
              );
              startFrame = frame - lag;
              let skip = pending.length * pcm.length - lag;
              for (const chunk of pending) {
                if (skip < chunk.length)
                  chunks.push(chunk.subarray(Math.max(0, skip)));
                skip -= chunk.length;
              }
              size = lag;
              pending.length = 0;
              aligned = true;
            } else {
              pending.push(pcm);
              if (pending.length * pcm.length > rate) pending.shift();
              tick({ elapsed: 0, level: 0, waiting: true });
              if (now - requested > 5000)
                finish("播放器未能同步，可改用本地参考音频或清唱。");
              return;
            }
          }
          const offset = frame - startFrame;
          if (aligned && offset + pcm.length > 0) {
            const part = pcm.subarray(
              Math.max(0, -offset),
              Math.min(pcm.length, length - offset),
            );
            chunks.push(part);
            size += part.length;
            if (size >= length) return finish();
            if (
              player &&
              Math.abs(player.read() - range.a - (size * 1000) / rate) > 700
            )
              return finish("视频缓冲或跳转，已停止录音，请检查对齐情况。");
          }
          if (now - lastTick > 40) {
            let level = 0;
            for (const x of pcm) level = Math.max(level, Math.abs(x));
            tick({
              elapsed: (offset * 1000) / rate,
              level,
              pitch:
                aligned && offset >= 0
                  ? monitor?.read(chunks, size)
                  : undefined,
            });
            lastTick = now;
          }
        };
      },
    );
  } finally {
    monitor?.close();
    clearInterval(timer);
    signal.removeEventListener("abort", release);
    release();
    processor?.port.close();
    processor?.disconnect();
    mic?.disconnect();
    if (backing) {
      backing.stop();
      backing.disconnect();
    }
    if (startedPlayer) player?.pause();
  }
}
