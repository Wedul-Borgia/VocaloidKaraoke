// Positive moves the recording right on the song timeline, negative moves it left.
export function shiftBounds(rawMs: number, rangeMs: number) {
  const bound = (ms: number) =>
    Math.max(0, Math.min(1000, Math.floor((ms - 100) / 10) * 10));
  return { min: -bound(rawMs), max: bound(rangeMs) };
}
export function clampShift(ms: number, rawMs: number, rangeMs: number) {
  const { min, max } = shiftBounds(rawMs, rangeMs);
  return Number.isFinite(ms)
    ? Math.max(min, Math.min(max, Math.round(ms / 10) * 10)) || 0
    : 0;
}
export function shiftLabel(ms: number) {
  return ms === 0
    ? "原始时间"
    : (ms > 0 ? "延后 " : "提前 ") + Math.abs(ms) + " ms";
}
// Return the intersection of a shifted recording and a preview window.
export function previewSpan(
  at: number,
  duration: number,
  shift: number,
  rawMs: number,
) {
  const start = Math.max(shift, at),
    end = Math.min(shift + rawMs, at + duration);
  return {
    delay: start - at,
    offset: start - shift,
    length: Math.max(0, end - start),
  };
}
export function signalLevel(samples: Float32Array) {
  let peak = 0,
    total = 0;
  for (const x of samples) {
    peak = Math.max(peak, Math.abs(x));
    total += x * x;
  }
  return {
    peak,
    db: Math.round(
      10 * Math.log10(Math.max(1e-10, total / Math.max(1, samples.length))),
    ),
  };
}
export function inputAdvice(quiet: number[], singing: number[], peak: number) {
  const percentile = (a: number[], p: number) =>
    [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
  if (quiet.length < 5 || singing.length < 5)
    return { message: "输入样本不足，请重新检测。" };
  const noise = percentile(quiet, 0.5),
    voice = percentile(singing, 0.9);
  const message =
    peak >= 0.99
      ? "输入接近上限，请降低麦克风增益。"
      : voice < -45
        ? "人声较弱，请靠近麦克风或提高输入音量。"
        : voice - noise < 12
          ? "人声与底噪接近，请到安静处重测。"
          : noise > -35
            ? "环境底噪较高，建议关掉外放并戴耳机。"
            : "输入电平合适，可以开始录音。";
  return { noise, voice, message };
}
