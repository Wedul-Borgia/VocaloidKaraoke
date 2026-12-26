import type { Line } from "../model.ts";
import { glyphs, timings } from "./karaoke.ts";
import { kanji } from "../reading/reading-parts.ts";
import { mora, replaceRuby, type Block } from "../reading/ruby.ts";

export type Point = {
  lane: "line" | "char" | "kana";
  i: number;
  block?: number;
};
export type Clip = { label: string; start: number; end: number; point: Point };
export const stamp = (ms: number) =>
  [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":") +
  "." +
  String(Math.round(ms) % 1000).padStart(3, "0");

export function tracks(line: Line, parts: Block[], duration: number) {
  const edges = timings(parts, line, duration).map(
    (t) => line.a + Math.round(t),
  );
  const offsets = [0],
    chars: Clip[] = [],
    sounds: Clip[] = [],
    words: Clip[] = [];
  let i = 0;
  for (const p of parts) {
    const first = i;
    for (const c of glyphs(p.base)) {
      offsets.push(offsets.at(-1)! + c.length);
      chars.push({
        label: c,
        start: edges[i],
        end: edges[i + 1],
        point: { lane: "char", i },
      });
      i++;
    }
    const start = edges[first],
      end = edges[i];
    words.push({
      label: p.base,
      start,
      end,
      point: { lane: "char", i: first },
    });
    if (!p.reading) continue;
    const units = mora(p.reading);
    const marks = [
      start,
      ...units
        .slice(1)
        .map(
          (_, j) =>
            start +
            ((p.beats?.at(-1) ?? Infinity) < end - start
              ? p.beats![j]
              : Math.round(((end - start) * (j + 1)) / units.length)),
        ),
      end,
    ];
    units.forEach((label, j) =>
      sounds.push({
        label,
        start: marks[j],
        end: marks[j + 1],
        point: { lane: "kana", i: j, block: p.start },
      }),
    );
  }
  const end = line.b || edges.at(-1)!;
  return { edges, offsets, chars, sounds, words, end, parts, line };
}
// Project one study sentence into timed KTV slots without changing its identity in the library.
export function ktvSegments(
  line: Line,
  parts: Block[],
  duration: number,
): Line[] {
  if (!line.ktvBreaks?.length) return [line];
  const t = tracks(line, parts, duration);
  const cuts = [0];
  for (const offset of line.ktvBreaks) {
    const i = t.offsets.indexOf(offset);
    if (
      i <= 0 ||
      t.edges[i] <= t.edges[cuts.at(-1)!] ||
      t.edges[i] >= t.end ||
      !line.jp.slice(t.offsets[cuts.at(-1)!], offset).trim() ||
      !line.jp.slice(offset).trim() ||
      parts.some((p) => p.reading && p.start < offset && p.end > offset)
    )
      continue;
    cuts.push(i);
  }
  if (cuts.length === 1) return [line];
  return cuts.map((i, n) => {
    const j = cuts[n + 1] ?? t.chars.length;
    const start = t.offsets[i],
      end = t.offsets[j],
      a = i ? t.edges[i] : line.a;
    const ruby = parts.flatMap((p) =>
      p.reading && p.start >= start && p.end <= end
        ? [
            {
              start: p.start - start,
              end: p.end - start,
              source: p.source ?? ("manual" as const),
              reading: p.reading,
              beats: p.beats,
            },
          ]
        : [],
    );
    return {
      ...line,
      id: line.id + "-" + i,
      a,
      b: cuts[n + 1] ? t.edges[j] : line.b,
      jp: line.jp.slice(start, end),
      kana: "",
      ruby,
      ktvBreaks: undefined,
      cues: t.offsets
        .slice(i, j + 1)
        .map((at, k): [number, number] => [at - start, t.edges[i + k] - a]),
    };
  });
}
export type Tracks = ReturnType<typeof tracks>;
export function locate(t: Tracks, p: Point): Clip | undefined {
  if (p.lane === "line")
    return {
      label: p.i ? "句尾" : "句首",
      start: p.i ? t.end : t.line.a,
      end: t.end,
      point: p,
    };
  if (p.lane === "char")
    return (
      t.chars[p.i] ??
      (p.i === t.chars.length
        ? { label: "字尾", start: t.edges.at(-1)!, end: t.end, point: p }
        : undefined)
    );
  return t.sounds.find((c) => c.point.block === p.block && c.point.i === p.i);
}

// Keep inner ruby marks inside their parent span when its duration changes.
function retime(t: Tracks, edges: number[], a: number, b: number): Line {
  const cues = t.offsets.map((offset, i): [number, number] => [
    offset,
    edges[i] - a,
  ]);
  const ruby = t.line.ruby?.map((r) => {
    if (!r.beats?.length) return r;
    const left = t.offsets.indexOf(r.start),
      right = t.offsets.indexOf(r.end);
    const old = t.edges[right] - t.edges[left],
      span = edges[right] - edges[left];
    if (old === span) return r;
    if (span <= r.beats.length || old <= 0)
      throw Error("词长不足，无法容纳现有分拍。");
    let last = 0;
    const beats = r.beats.map(
      (n, j) =>
        (last = Math.min(
          span - r.beats!.length + j,
          Math.max(last + 1, Math.round((n * span) / old)),
        )),
    );
    return { ...r, beats };
  });
  return { ...t.line, a, b, cues, ruby };
}
// Move both shared word boundaries together, retaining the rhythm within them.
export function editWordRange(
  t: Tracks,
  from: number,
  to: number,
  start: number,
  end: number,
): Line {
  const left = t.offsets.indexOf(from),
    right = t.offsets.indexOf(to);
  if (left < 0 || right <= left)
    throw Error("无法定位词界，请在时间轴中校对。");
  const low = left ? t.edges[left - 1] + 1 : t.line.a;
  const high =
    right < t.edges.length - 1 ? t.edges[right + 1] - 1 : t.line.b || Infinity;
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    end - start < right - left
  )
    throw Error("结束时间要晚于开始时间，并为每个字保留至少 1 ms。");
  if (start < low) throw Error("起点不能早于 " + stamp(low) + "（歌词时间）。");
  if (end > high) throw Error("终点不能晚于 " + stamp(high) + "（歌词时间）。");
  const edges = [...t.edges];
  const span = t.edges[right] - t.edges[left];
  edges[left] = start;
  for (let i = left + 1; i < right; i++) {
    const fraction =
      span > 0
        ? (t.edges[i] - t.edges[left]) / span
        : (i - left) / (right - left);
    edges[i] = Math.min(
      end - (right - i),
      Math.max(edges[i - 1] + 1, start + Math.round(fraction * (end - start))),
    );
  }
  edges[right] = end;
  return retime(t, edges, t.line.a, t.line.b);
}
// Line handles trim the outer glyphs only. All interior marks stay on the media clock.
export function trimLine(t: Tracks, a: number, b: number): Line {
  if (a < 0 || b <= a) throw Error("句尾需要晚于句首。");
  const edges = t.edges.slice();
  edges[0] = t.edges[0] === t.line.a ? a : Math.max(a, edges[0]);
  edges[edges.length - 1] =
    t.edges.at(-1) === t.end ? b : Math.min(b, t.edges.at(-1)!);
  if (
    edges.some((ms, i) => i > 0 && ms < edges[i - 1]) ||
    (edges[1] <= edges[0] && t.edges[1] > t.edges[0]) ||
    (edges.at(-1)! <= edges.at(-2)! && t.edges.at(-1)! > t.edges.at(-2)!)
  )
    throw Error("不能越过相邻字的打点，请先调整原文轨。");
  const ruby = t.line.ruby?.map((r) => {
    if (!r.beats?.length) return r;
    const i = t.offsets.indexOf(r.start),
      j = t.offsets.indexOf(r.end);
    const beats = r.beats.map((ms) => ms + t.edges[i] - edges[i]);
    if (beats[0] <= 0 || beats.at(-1)! >= edges[j] - edges[i])
      throw Error("不能越过已有假名分拍。");
    return { ...r, beats };
  });
  return {
    ...t.line,
    a,
    b,
    ruby,
    cues: t.offsets.map((offset, i) => [offset, edges[i] - a]),
  };
}
function adjust(
  marks: number[],
  i: number,
  ms: number,
  low: number,
  high: number,
  tap: boolean,
) {
  const out = [...marks];
  const min = i ? Math.max(low, marks[i - 1] + 1) : low;
  const max =
    i === marks.length - 1
      ? high
      : tap
        ? high - (marks.length - 1 - i)
        : marks[i + 1] - 1;
  if (ms < min || ms > max) throw Error("时间越过相邻分界或超出范围。");
  out[i] = ms;
  if (tap && i < marks.length - 1 && ms >= marks[i + 1]) {
    for (let j = i + 1; j < marks.length; j++)
      out[j] = Math.round(
        ms + ((high - ms) * (j - i)) / (marks.length - 1 - i),
      );
  }
  return out;
}
export function editPoint(
  t: Tracks,
  p: Point,
  ms: number,
  duration: number,
  tap = false,
): Line {
  if (!Number.isSafeInteger(ms) || ms < 0 || (duration && ms > duration))
    throw Error("时间超出视频范围。");
  if (p.lane === "line")
    return trimLine(t, p.i ? t.line.a : ms, p.i ? ms : t.end);
  if (p.lane === "char") {
    const edges = adjust(t.edges, p.i, ms, t.line.a, t.end, tap);
    return retime(t, edges, t.line.a, t.end);
  }
  const part = t.parts.find((b) => b.start === p.block);
  if (!part?.reading || !p.i) throw Error("首拍跟随原文字首，请调整原文轨。");
  const group = t.sounds.filter((c) => c.point.block === part.start);
  const start = group[0].start,
    end = group.at(-1)!.end;
  const beats = adjust(
    [...group.map((c) => c.start), end],
    p.i,
    ms,
    start,
    end,
    tap,
  )
    .slice(1, -1)
    .map((n) => n - start);
  return replaceRuby(t.line, part.start, part.end, {
    start: part.start,
    end: part.end,
    reading: part.reading,
    source: "manual",
    beats,
  });
}
// Apply a playback lead to the stored lyric clock. Standalone practice
// markers refer to video time and must not move with the lyrics.
export function applyLyricLead(lines: Line[], lead: number, duration: number) {
  if (!Number.isSafeInteger(lead) || !lead || Math.abs(lead) > 5000)
    throw Error("请先调整歌词校准。");
  let previous = -1;
  let clipped = false;
  let count = 0;
  const next = lines.map((line) => {
    if (!line.jp.trim()) return line;
    const start = line.a - lead;
    const a = Math.max(0, start);
    const end = line.b ? line.b - lead : 0;
    const b = duration > 0 ? Math.min(duration, end) : end;
    if (
      !Number.isSafeInteger(a) ||
      !Number.isSafeInteger(b) ||
      (line.b && b <= a) ||
      (duration > 0 && a >= duration) ||
      (previous === 0 && a === 0 && start <= 0)
    )
      throw Error("偏移会使歌词整句越界或挤在零点，未修改。请缩小偏移。");
    previous = a;
    count++;
    const moved = { ...line, a, b };
    const limit = b || duration || Infinity;
    const trim =
      start < 0 || b !== end || start + (line.cues?.at(-1)?.[1] ?? 0) > limit;
    if (trim) {
      if (line.ruby?.some((r) => r.beats?.length))
        throw Error("边界处有假名分拍，裁剪可能破坏打点。请缩小偏移。");
      clipped = true;
      if (line.cues)
        moved.cues = line.cues.map(([i, t]) => [
          i,
          Math.max(0, Math.min(limit, start + t) - a),
        ]);
    }
    return moved;
  });
  if (!count) throw Error("当前版本还没有歌词。");
  return { lines: next.sort((x, y) => x.a - y.a), count, clipped };
}

export function shiftRange(
  lines: Line[],
  ids: Set<string>,
  delta: number,
  duration: number,
) {
  if (!Number.isSafeInteger(delta) || !delta)
    throw Error("请输入非零的整数毫秒数。");
  const result = lines.map((l) => {
    if (!l.jp || !ids.has(l.id)) return l;
    const a = l.a + delta,
      b = l.b ? l.b + delta : 0;
    if (
      a < 0 ||
      !Number.isSafeInteger(a) ||
      !Number.isSafeInteger(b) ||
      (duration && (a >= duration || b > duration))
    )
      throw Error("偏移超出可用时间，未移动任何句子。");
    return { ...l, a, b };
  });
  const lyrics = result.filter((l) => l.jp);
  lyrics.forEach((l, i) => {
    const prev = lyrics[i - 1];
    if (
      prev &&
      ids.has(prev.id) !== ids.has(l.id) &&
      (prev.a >= l.a || prev.b > l.a)
    )
      throw Error("偏移会与相邻歌词重叠，请缩小偏移或扩大选区。");
  });
  return result;
}
export function issues(
  line: Line,
  parts: Block[],
  next: Line | undefined,
  duration: number,
) {
  const labels: string[] = [];
  if (next && (line.b > next.a || line.a >= next.a)) labels.push("重叠");
  if (!line.b) labels.push("缺句尾");
  if (duration && (line.a >= duration || line.b > duration))
    labels.push("超出时长");
  if (line.b && line.cues?.some((c) => line.a + c[1] > line.b))
    labels.push("逐字越界");
  if (parts.some((p) => kanji.test(p.base) && !p.reading && !p.source))
    labels.push("缺注音");
  if (parts.some((p) => p.beats?.length)) {
    const t = tracks(line, parts, duration);
    if (
      parts.some(
        (p, i) =>
          p.beats?.length &&
          p.beats.at(-1)! >= t.words[i].end - t.words[i].start,
      )
    )
      labels.push("分拍越界");
  }
  return labels;
}
