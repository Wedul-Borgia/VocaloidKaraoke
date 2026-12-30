import { alignedVoice } from "./alignedVoice";
import { useState, useEffect } from "react";
import type { PitchTrack } from "../../domain/pitch";
import { analyzePitch } from "./analyzePitch";
export function usePitch(
  source: AudioBuffer | Blob | undefined,
  offset: number,
  length: number,
  decode: (file: Blob) => Promise<AudioBuffer>,
  shift = 0,
) {
  const [result, set] = useState<{
    source: AudioBuffer | Blob;
    track?: PitchTrack;
    buffer?: AudioBuffer;
    error?: string;
  }>();
  useEffect(() => {
    if (!source) {
      set(undefined);
      return;
    }
    const session = new AbortController();
    async function run(input: AudioBuffer | Blob) {
      try {
        const buffer =
          input instanceof Blob
            ? alignedVoice(await decode(input), shift, length)
            : input;
        if (session.signal.aborted) return;
        if (buffer.duration * 1000 <= offset) {
          set({ source: input, error: "参考音频未覆盖此时间段。" });
          return;
        }
        const track = await analyzePitch(
          buffer,
          offset,
          length,
          session.signal,
        );
        if (!session.signal.aborted) set({ source: input, track, buffer });
      } catch {
        if (!session.signal.aborted)
          set({
            source: input,
            error: "本机分析失败，请重新打开分析或检查音频。",
          });
      }
    }
    void run(source);
    return () => session.abort();
  }, [source, offset, length, decode, shift]);
  return source && result?.source === source ? result : undefined;
}
