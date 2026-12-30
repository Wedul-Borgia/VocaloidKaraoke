import { cleanPitch, hop, type PitchTrack } from "../../domain/pitch";

// Transfer only a copy of the active chunk. Keep the original AudioBuffer playable.
// The extra margin means a frame either side of a chunk boundary sees the same samples.
export async function analyzePitch(
  buffer: AudioBuffer,
  start: number,
  length: number,
  signal: AbortSignal,
) {
  const rate = buffer.sampleRate;
  const duration = Math.min(buffer.duration * 1000 - start, length);
  if (duration <= 0) throw Error("音频没有覆盖所选范围。");
  const size = Math.floor(duration / hop);
  const hz = new Float32Array(size),
    confidence = new Float32Array(size);
  const worker = new Worker("/pitch-worker.js");
  try {
    const offset = Math.round((start * rate) / 1000);
    const limit = Math.min(
      buffer.length,
      Math.round(((start + duration) * rate) / 1000),
    );
    for (let frame = 0; frame < size; frame += 1000) {
      signal.throwIfAborted();
      const frames = Math.min(size - frame, 1000);
      const left = Math.max(0, Math.floor(((frame * hop - 60) * rate) / 1000));
      const right = Math.min(
        limit - offset,
        Math.ceil((((frame + frames) * hop + 60) * rate) / 1000),
      );
      const pcm = new Float32Array(right - left);
      buffer.copyFromChannel(pcm, 0, offset + left);
      if (buffer.numberOfChannels > 1) {
        const channel = new Float32Array(pcm.length);
        for (let c = 1; c < buffer.numberOfChannels; c++) {
          buffer.copyFromChannel(channel, c, offset + left);
          for (let i = 0; i < pcm.length; i++) pcm[i] += channel[i];
        }
        for (let i = 0; i < pcm.length; i++) pcm[i] /= buffer.numberOfChannels;
      }
      const first = frame * hop + hop / 2 - (left * 1000) / rate;
      const chunk = await new Promise<PitchTrack>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        worker.onmessage = (e) => {
          signal.removeEventListener("abort", abort);
          resolve(e.data);
        };
        worker.onerror = () => {
          signal.removeEventListener("abort", abort);
          reject(Error("worker"));
        };
        worker.postMessage({ pcm, rate, frames, first }, [pcm.buffer]);
      });
      hz.set(chunk.hz, frame);
      confidence.set(chunk.confidence, frame);
    }
    return cleanPitch({ hz, confidence });
  } finally {
    worker.terminate();
  }
}
