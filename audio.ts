// Render the original practice melody locally, without a media download.
export function melody() {
  const hz = 22050,
    size = hz * 15 * 2;
  const data = new ArrayBuffer(44 + size),
    view = new DataView(data);
  const ascii = (at: number, s: string) =>
    [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + size, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, hz, true);
  view.setUint32(28, hz * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, size, true);
  const notes = [
    64, 67, 69, 71, 72, 71, 67, 64, 62, 0, 65, 65, 69, 72, 74, 72, 69, 67, 64,
    0, 62, 64, 67, 69, 71, 74, 72, 67, 72, 0,
  ];
  const bass = [48, 43, 41, 45, 43, 48];
  function tone(n: number, t: number, len: number) {
    const p = 2 * Math.PI * 440 * 2 ** ((n - 69) / 12) * t;
    return (
      (Math.sin(p) + 0.26 * Math.sin(2 * p)) *
      Math.min(1, t * 100, (len - t) * 20) *
      Math.exp(-2 * t)
    );
  }
  for (let i = 0; i < size / 2; i++) {
    const t = i / hz,
      n = notes[Math.floor(2 * t)],
      b = bass[Math.floor(t / 2.5)];
    view.setInt16(
      44 + i * 2,
      10000 *
        ((n ? tone(n, t % 0.5, 0.5) : 0) +
          0.55 * tone(b, t % 2.5, 2.5) +
          0.28 * tone(b + 7, t % 2.5, 2.5)),
      true,
    );
  }
  return URL.createObjectURL(new Blob([data], { type: "audio/wav" }));
}
