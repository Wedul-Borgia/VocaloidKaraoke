type Curve = { Target: string; Id: string; Segments: number[] };

// Validate segment lengths before handing local data to the Cubism parser.
export function validMotion(data: { Meta?: Record<string, number>; Curves?: Curve[] }) {
  const meta = data?.Meta;
  if (!meta || !Number.isFinite(meta.Duration) || meta.Duration <= 0 || meta.Duration > 180 ||
      !Array.isArray(data.Curves) || !data.Curves.length || data.Curves.length > 512 ||
      meta.CurveCount !== data.Curves.length) return false;
  let points = 0, segments = 0;
  for (const curve of data.Curves) {
    const s = curve?.Segments;
    if (!["Model", "Parameter", "PartOpacity"].includes(curve?.Target) ||
        typeof curve.Id !== "string" || !Array.isArray(s) || s.length < 5 ||
        !s.every(Number.isFinite)) return false;
    points++;
    for (let i = 2; i < s.length;) {
      const type = s[i];
      if (![0, 1, 2, 3].includes(type)) return false;
      const next = i + (type === 1 ? 7 : 3);
      if (next > s.length || s[next - 2] < s[i - 2]) return false;
      points += type === 1 ? 3 : 1;
      segments++;
      i = next;
    }
  }
  return segments === meta.TotalSegmentCount && points === meta.TotalPointCount;
}

export async function readMotions(files: Map<string, File>, root: string) {
  const motions = [];
  let bytes = 0;
  for (const [path, file] of files) {
    if (!path.startsWith(root) || !path.endsWith(".motion3.json") ||
        file.size > 4 * 1024 ** 2 || bytes + file.size > 16 * 1024 ** 2) continue;
    bytes += file.size;
    try {
      const data = JSON.parse(await file.text());
      if (validMotion(data)) motions.push({ name: path.slice(root.length, -13), file });
    } catch { /* Ignore malformed optional animations. */ }
    if (motions.length === 32) break;
  }
  return motions;
}
