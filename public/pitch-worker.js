// Local, monophonic YIN detector. The caller supplies mono PCM and frame centres.
// Unvoiced frames stay at zero. Never join gaps or extrapolate past the take.
function detect(pcm, rate, frames, first) {
  const stride = Math.max(1, Math.floor(rate / 11000));
  const sr = rate / stride;
  const data = new Float32Array(Math.floor(pcm.length / stride));
  // Two cascaded moving averages before decimation. Remove DC on the input.
  let prev = 0,
    dc = 0;
  for (let i = 0; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < stride; j++) sum += pcm[i * stride + j];
    const value = (prev + sum) / (2 * stride);
    prev = sum;
    dc += 0.006 * (value - dc);
    data[i] = value - dc;
  }
  const span = Math.round(sr * 0.035),
    maxLag = Math.ceil(sr / 70) + 1;
  const raw = new Float64Array(maxLag + 1),
    normalized = new Float64Array(maxLag + 1);
  const hz = new Float32Array(frames),
    confidence = new Float32Array(frames);
  for (let k = 0; k < frames; k++) {
    const centre = Math.round(((first + k * 20) * sr) / 1000);
    const start = centre - Math.floor((span + maxLag) / 2);
    if (start < 0 || start + span + maxLag > data.length) continue;
    let energy = 0;
    for (let i = start; i < start + span; i++) energy += data[i] * data[i];
    if (energy < span * 0.005 ** 2) continue;
    let total = 0,
      lag = 0;
    normalized[0] = 1;
    for (let t = 1; t <= maxLag; t++) {
      let diff = 0;
      // Centre each pair of spans on the frame. A fixed left edge biases
      // short periods towards earlier samples during slides and vibrato.
      const edge = centre - Math.floor((span + t) / 2);
      for (let i = edge; i < edge + span; i++) {
        const d = data[i] - data[i + t];
        diff += d * d;
      }
      raw[t] = diff;
      total += diff;
      normalized[t] = total > 0 ? (diff * t) / total : 1;
      if (
        t > 2 &&
        normalized[t - 1] < 0.35 &&
        normalized[t - 1] < normalized[t] &&
        normalized[t - 1] <= normalized[t - 2]
      ) {
        // Check the interpolated trough before rejecting a fractional period.
        // A high voice with a weak fundamental can otherwise jump down an octave.
        const left = raw[t - 2],
          mid = raw[t - 1],
          right = raw[t];
        const curvature = left + right - 2 * mid;
        if (curvature <= 0) continue;
        const floor = mid - (left - right) ** 2 / (8 * curvature);
        const residual = mid ? normalized[t - 1] * Math.max(0, floor / mid) : 0;
        if (residual < 0.14) {
          lag = t - 1;
          normalized[lag] = residual;
          break;
        }
      }
    }
    if (!lag) continue;
    const l = raw[lag - 1],
      m = raw[lag],
      r = raw[lag + 1];
    const curvature = l + r - 2 * m;
    if (curvature <= 0) continue;
    const shift = (l - r) / (2 * curvature);
    const f = sr / (lag + Math.min(0.5, Math.max(-0.5, shift)));
    if (!(f >= 69.8 && f <= 1003)) continue;
    hz[k] = f;
    confidence[k] = 1 - normalized[lag];
  }
  return { hz, confidence };
}
self.onmessage = ({ data }) => {
  const { pcm, rate, frames, first } = data;
  const out = detect(pcm, rate, frames, first);
  self.postMessage(out, [out.hz.buffer, out.confidence.buffer]);
};
