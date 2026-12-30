import { clampShift } from "../../domain/calibration";
// Construct a temporary mono view only when the correction is applied.
// The original take's WAV, timestamps and sample rate are never modified.
export function alignedVoice(
  raw: AudioBuffer,
  shift: number,
  duration: number,
) {
  const ms = clampShift(shift, raw.duration * 1000, duration);
  if (!ms) return raw;
  const rate = raw.sampleRate;
  const delta = Math.round((ms * rate) / 1000);
  const length = Math.min(
    Math.round((duration * rate) / 1000),
    raw.length + delta,
  );
  const buffer = new AudioBuffer({
    length,
    sampleRate: rate,
    numberOfChannels: 1,
  });
  buffer.copyToChannel(
    raw.getChannelData(0).subarray(Math.max(0, -delta)),
    0,
    Math.max(0, delta),
  );
  return buffer;
}
