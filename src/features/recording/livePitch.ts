import { filterPitch, hop, type PitchTrack } from "../../domain/pitch.ts";

export const liveSeconds = 4;
const bins = (liveSeconds * 1000) / hop;

// One request at a time. Index results by captured sample time, never wall time.
// A slow worker can leave a gap but cannot delay capture or replay stale notes.
export function createLivePitch(rate: number) {
  let worker: Worker | undefined;
  let pending = false;
  let requested = 0;
  let completed = 0;
  const history = new Float32Array(bins);
  function close() {
    worker?.terminate();
    worker = undefined;
  }
  try {
    worker = new Worker("/pitch-worker.js");
    worker.onerror = (event) => {
      event.preventDefault();
      close();
    };
    worker.onmessageerror = close;
    worker.onmessage = ({ data }: MessageEvent<PitchTrack>) => {
      if (!worker) return;
      const advance = Math.min(bins, requested - completed);
      history.copyWithin(0, advance);
      history.fill(0, bins - advance);
      for (let i = 0; i < data.hz.length; i++) {
        if (data.confidence[i] >= 0.92)
          history[bins - data.hz.length + i] = data.hz[i];
      }
      completed = requested;
      pending = false;
    };
  } catch {
    close();
  }

  function read(chunks: Float32Array[], size: number) {
    if (!worker) return null;
    // Leave room for the detector's centred ~50 ms window. Use the same
    // 20 ms grid as the offline track, including the first partial mic block.
    const end = Math.max(0, Math.floor(((size * 1000) / rate - 20) / hop));
    if (!pending && end - requested >= 2) {
      const frames = Math.min(6, end - requested);
      const start = end - frames;
      const left = Math.max(0, Math.floor(((start * hop - 60) * rate) / 1000));
      const pcm = new Float32Array(size - left);
      // Transfer only a copy of the tail. The take still owns every chunk.
      let offset = pcm.length;
      for (let i = chunks.length - 1; offset > 0; i--) {
        const chunk = chunks[i];
        const count = Math.min(offset, chunk.length);
        offset -= count;
        pcm.set(chunk.subarray(chunk.length - count), offset);
      }
      requested = end;
      pending = true;
      const first = start * hop + hop / 2 - (left * 1000) / rate;
      try {
        worker.postMessage({ pcm, rate, frames, first }, [pcm.buffer]);
      } catch {
        close();
        return null;
      }
    }
    const hz = filterPitch(history);
    // Don't freeze a last known pitch when the worker stops responding.
    const behind = Math.min(bins, end - completed);
    if (behind * hop > 120) {
      hz.copyWithin(0, behind);
      hz.fill(0, bins - behind);
    }
    return hz;
  }
  return { read, close };
}
