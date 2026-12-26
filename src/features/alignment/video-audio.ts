// A single session is owned by the alignment dialog. Never use a microphone.
export type VideoSource = {
  kind: "demo" | "bili" | "youtube";
  duration: number;
  position: () => number;
  ended: () => boolean;
  problem: () => string;
  canSpeed?: boolean;
  actualRate?: () => number;
  play: (speed?: number) => void;
  restore: () => void;
  demoUrl?: string;
  direct?: (signal: AbortSignal) => Promise<ArrayBuffer>;
};
type ShareDevices = MediaDevices & {
  setCaptureHandleConfig?: (config: {
    handle?: string;
    permittedOrigins?: string[];
  }) => void;
};
type TabTrack = MediaStreamTrack & {
  getCaptureHandle?: () => { handle: string } | null;
};

async function shareTab(signal: AbortSignal) {
  const devices = navigator.mediaDevices as ShareDevices | undefined;
  if (
    !devices?.getDisplayMedia ||
    !devices.setCaptureHandleConfig ||
    window.top !== window
  )
    throw Error(
      "请用桌面 Chrome 或 Edge 在独立标签页打开本网站，或选择本地音频。",
    );
  const handle = crypto.randomUUID();
  devices.setCaptureHandleConfig({
    handle,
    permittedOrigins: [location.origin],
  });
  let media: MediaStream | undefined;
  try {
    const options = {
      video: { displaySurface: "browser" },
      audio: {
        suppressLocalAudioPlayback: false,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      preferCurrentTab: true,
      selfBrowserSurface: "include",
      surfaceSwitching: "exclude",
      systemAudio: "exclude",
      monitorTypeSurfaces: "exclude",
    };
    media = await devices.getDisplayMedia(options);
    signal.throwIfAborted();
    const video = media.getVideoTracks()[0] as TabTrack | undefined;
    if (
      video?.getSettings().displaySurface !== "browser" ||
      video.getCaptureHandle?.()?.handle !== handle
    )
      throw Error("未选中当前练歌标签页，已停止共享。请重新选择当前标签页。");
    // The picker requires a video track. Discard it without ever reading a frame.
    video.stop();
    const track = media.getAudioTracks()[0];
    if (!track || track.readyState === "ended")
      throw Error(
        "没有收到声音，请选择当前标签页并勾选「同时分享标签页音频」。",
      );
    return media;
  } catch (error) {
    media?.getTracks().forEach((t) => t.stop());
    if (error instanceof DOMException)
      throw Error("未获得标签页音频授权。可以重试或选择本地音频。");
    throw error;
  } finally {
    devices.setCaptureHandleConfig({});
  }
}

const rate = 12000;
// Embedded players may round duration up or omit their final progress event.
// Keep listening through the missing tail before treating a stall as EOF.
export function nearEnd(ms: number, duration: number) {
  return ms > 0 && duration - ms <= Math.min(1000, duration * 0.1);
}
// The tab's audio clock continues through buffering. Map samples to media
// time in runs and re-anchor on stalls instead of shifting the rest of the song.
export class AudioTimeline {
  private base: number | undefined;
  private last = 0;
  private lastFrame = 0;
  private written = 0;
  private peak = 0;
  readonly pcm: Float32Array;
  constructor(duration: number) {
    this.pcm = new Float32Array(Math.round(duration * 12));
  }
  position(frame: number, ms: number) {
    if (!Number.isFinite(ms) || (ms <= 0 && this.base === undefined)) return;
    if (ms === this.last) return;
    const change = ms - this.last;
    const drift = frame - this.lastFrame - change * 12;
    if (change < -200 || drift < -12000)
      throw Error("检测到跳转，请保持视频从头连续播放。");
    if (this.base === undefined || drift > 3000)
      this.base = frame - Math.round(ms * 12);
    this.last = ms;
    this.lastFrame = frame;
  }
  put(frame: number, data: Float32Array) {
    if (this.base === undefined) return;
    const start = frame - this.base;
    const end = Math.min(
      start + data.length,
      this.pcm.length,
      nearEnd(this.last, this.pcm.length / 12)
        ? this.pcm.length
        : this.last * 12 + 3000,
    );
    for (let i = Math.max(start, 0); i < end; i++) {
      const v = data[i - start];
      this.peak = Math.max(this.peak, Math.abs(v));
      this.pcm[i] = v;
    }
    if (end > start) this.written = Math.max(this.written, end);
  }
  finish() {
    if (this.peak < 0.0001)
      throw Error("采集结果为静音，请检查视频是否有声音，或选择本地音频。");
    if (this.written < this.pcm.length - 6000)
      throw Error("声音采集不完整，请保持标签页在前台后重试。");
    return this.pcm;
  }
}
export async function captureVideo(
  source: VideoSource,
  signal: AbortSignal,
  report: (ms: number) => void,
  speed = 1,
  onSamples?: (samples: Float32Array) => void,
) {
  if (source.kind === "demo") {
    if (!source.demoUrl) throw Error("示例音频正在加载，请稍后重试。");
    const response = await fetch(source.demoUrl, { signal });
    const decoded = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
      await response.arrayBuffer(),
    );
    signal.throwIfAborted();
    return decoded;
  }
  const reason = source.problem();
  if (reason) throw Error(reason);
  if (!Number.isFinite(source.duration) || source.duration <= 0)
    throw Error("尚未获取视频时长，请先加载视频。");
  if (speed !== 1 && (!source.canSpeed || speed !== 2))
    throw Error("不支持该采集速度");
  const media = await shareTab(signal);
  const track = media.getAudioTracks()[0];
  const release = () => media.getTracks().forEach((t) => t.stop());
  signal.addEventListener("abort", release, { once: true });
  let context: AudioContext | undefined;
  let node: AudioWorkletNode | undefined;
  let played = false;
  let timer: number | undefined;
  try {
    signal.throwIfAborted();
    context = new AudioContext({ sampleRate: rate });
    const ctx = context;
    await ctx.audioWorklet.addModule("/tab-audio.js");
    signal.throwIfAborted();
    await ctx.resume();
    signal.throwIfAborted();
    if (ctx.state !== "running") throw Error("音频设备未就绪，请重试。");
    const timeline = new AudioTimeline(source.duration);
    let sent = 0;
    const stream = ctx.createMediaStreamSource(new MediaStream([track]));
    const processor = new AudioWorkletNode(ctx, "uta-tab-audio", {
      channelCount: 1,
      channelCountMode: "explicit",
    });
    node = processor;
    stream.connect(processor).connect(ctx.destination);
    await new Promise<void>((resolve, reject) => {
      let lastTime = performance.now(),
        lastPos = 0,
        ending = 0;
      const queue: { frame: number; pcm: Float32Array }[] = [];
      const fail = () => reject(Error("共享已中断，已丢弃本次采集。"));
      track.addEventListener("ended", fail, { once: true });
      signal.addEventListener("abort", fail, { once: true });
      if (track.readyState === "ended" || signal.aborted) {
        fail();
        return;
      }
      processor.port.onmessage = ({ data }) => {
        queue.push(data);
        // Retain the lead-in until the first player progress message arrives.
        if (!lastPos && queue.length > 32) queue.shift();
        if (lastPos) {
          for (const chunk of queue.splice(0)) {
            if (speed === 1) timeline.put(chunk.frame, chunk.pcm);
            else {
              const expanded = new Float32Array(chunk.pcm.length * 2);
              for (let i = 0; i < chunk.pcm.length; i++) {
                expanded[2 * i] = chunk.pcm[i];
                expanded[2 * i + 1] =
                  (chunk.pcm[i] + (chunk.pcm[i + 1] ?? chunk.pcm[i])) / 2;
              }
              timeline.put(chunk.frame * speed, expanded);
            }
          }
        }
      };
      processor.onprocessorerror = fail;
      played = true;
      source.play(speed);
      report(0);
      timer = window.setInterval(() => {
        try {
          const now = performance.now();
          if (ending) {
            if (now - ending > 250) {
              report(source.duration);
              resolve();
            }
            return;
          }
          const pos = source.position();
          // Some players rewind immediately after the last frame.
          if (
            nearEnd(lastPos, source.duration) &&
            (source.ended() || pos === 0)
          ) {
            ending = Math.max(now, lastTime + source.duration - lastPos);
            return;
          }
          // Some embeds briefly report the old seek position before rewinding.
          if (!lastPos && pos > 1500 && now - lastTime < 1500) return;
          if (pos !== lastPos) {
            if (
              pos > 1500 &&
              source.actualRate &&
              source.actualRate() !== speed
            )
              throw Error("播放速度不匹配，请改用原速重试。");
            timeline.position(Math.round(ctx.currentTime * rate * speed), pos);
            const until = Math.min(
              timeline.pcm.length,
              Math.floor((pos - 1500) * 12),
            );
            if (onSamples && until - sent >= rate * 3) {
              onSamples(timeline.pcm.slice(sent, until));
              sent = until;
            }
            lastTime = now;
            lastPos = pos;
            report(pos);
          }
          if (
            pos >= source.duration - 45 ||
            (nearEnd(pos, source.duration) &&
              now - lastTime >=
                source.duration - pos + (source.ended() ? 0 : 500))
          )
            ending = now;
          if (now - lastTime > 15000)
            throw Error("播放长时间未推进，请检查视频是否被暂停或正在缓冲。");
        } catch (e) {
          reject(e);
        }
      }, 35);
    });
    signal.throwIfAborted();
    const samples = timeline.finish();
    onSamples?.(samples.slice(sent));
    const result = ctx.createBuffer(1, samples.length, rate);
    result.getChannelData(0).set(samples);
    return result;
  } finally {
    clearInterval(timer);
    signal.removeEventListener("abort", release);
    release();
    node?.port.close();
    node?.disconnect();
    if (context) void context.close();
    if (played) source.restore();
  }
}
