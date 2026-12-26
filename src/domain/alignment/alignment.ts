import type { Attack, Features } from "./onsets.ts";
import type { Line } from "../model.ts";
import type { Block } from "../reading/ruby.ts";
import { tracks } from "../lyrics/timeline.ts";

export type AlignmentRow = { line: Line; parts: Block[] };
export type Suggestion = { start: number; strong: boolean; found: boolean };
export type Change = {
  line: Line;
  next: Line;
  hits: number;
  reason: string;
  changed: boolean;
  blocked: boolean;
};

function lower(items: Attack[], time: number) {
  let l = 0,
    r = items.length;
  while (l < r) {
    const mid = (l + r) >>> 1;
    if (items[mid].ms < time) l = mid + 1;
    else r = mid;
  }
  return l;
}
function near(items: Attack[], time: number, radius: number) {
  return items.slice(
    lower(items, time - radius),
    lower(items, time + radius + 1),
  );
}
function lead(l: Line) {
  return l.cues?.[0]?.[0] === 0 ? l.cues[0][1] : 0;
}

// Each anchor votes only once per lag bin. Broad agreement across the song
// is stronger evidence than a single nearby drum hit.
function findLag(anchors: number[], audio: Features, radius: number) {
  const votes = new Map<number, number>();
  for (const start of anchors) {
    const local = new Map<number, number>();
    for (const p of near(audio.attacks, start, radius)) {
      const bin = Math.round((p.ms - start) / 50);
      for (let d = -1; d <= 1; d++) {
        const score = (d ? 0.66 : 1) * p.strength;
        local.set(bin + d, Math.max(local.get(bin + d) ?? 0, score));
      }
    }
    for (const [bin, v] of local) votes.set(bin, (votes.get(bin) ?? 0) + v);
  }
  let best = 0,
    max = 0;
  for (const [bin, v] of votes) {
    const score = v * (1 - (0.23 * Math.abs(bin * 50)) / radius);
    if (score > max) {
      best = bin * 50;
      max = score;
    }
  }
  if (!max) return { lag: 0, found: false, strong: false };
  // Refine to the median of the agreeing onset differences, in milliseconds.
  const matches: number[] = [];
  for (const at of anchors) {
    const p = near(audio.attacks, at + best, 65)
      .filter((p) => Math.abs(p.ms - at) <= radius)
      .sort((a, b) => b.strength - a.strength)[0];
    if (p) matches.push(p.ms - at);
  }
  matches.sort((a, b) => a - b);
  const lag = matches[Math.floor(matches.length / 2)] ?? 0;
  return {
    lag,
    found: matches.length > 0,
    strong:
      anchors.length >= 2 &&
      max >= 0.42 * anchors.length &&
      matches.length >= 0.5 * anchors.length,
  };
}

type Candidate = { start: number; hit?: Attack; score: number; parent: number };
export function suggest(
  lines: Line[],
  audio: Features,
  radius: number,
  rigid = false,
): Suggestion[] {
  if (!lines.length) return [];
  const anchors = lines.flatMap((l) => {
    const points = [l.a + lead(l)];
    if (rigid)
      for (const [off, n] of l.cues ?? [])
        if (off > 0 && off < l.jp.length && n > 0) points.push(l.a + n);
    return points;
  });
  const estimate = findLag([...new Set(anchors)], audio, radius);
  if (rigid)
    return lines.map((l) => ({
      start: l.a + estimate.lag,
      found: estimate.found,
      strong: estimate.strong,
    }));
  const lag = estimate.strong ? estimate.lag : 0;
  const layers: Candidate[][] = [];
  for (const [i, line] of lines.entries()) {
    const offset = lead(line);
    const layer: Candidate[] = [{ start: line.a, score: 0.28, parent: -1 }];
    for (const hit of near(audio.attacks, line.a + offset, radius)) {
      const start = hit.ms - offset;
      if (start < 0) continue;
      const distance = Math.abs(start - line.a - lag);
      const score =
        hit.strength -
        (0.33 * distance) / radius -
        0.09 * Math.min(1, distance / 300);
      layer.push({ start, score, parent: -1, hit });
    }
    if (i) {
      const gap = line.a - lines[i - 1].a;
      for (const item of layer) {
        let best = -Infinity;
        for (const [j, prev] of layers[i - 1].entries()) {
          const interval = item.start - prev.start;
          if (interval < Math.min(100, gap)) continue;
          const score =
            prev.score -
            0.35 *
              Math.min(1, Math.abs(interval - gap) / Math.max(200, gap * 0.2));
          if (score > best) {
            best = score;
            item.parent = j;
          }
        }
        item.score += best;
      }
    }
    layers.push(layer);
  }
  // Trace a monotonic path, keeping the original timestamp as a fallback.
  const path: Suggestion[] = [];
  const last = layers.at(-1)!;
  let index = last.reduce(
    (best, x, i) => (x.score > last[best].score ? i : best),
    0,
  );
  for (let i = layers.length - 1; i >= 0; i--) {
    const { start, hit, parent } = layers[i][index];
    const deviation = Math.abs(start - lines[i].a - lag);
    const strong =
      !!hit && hit.strength >= 0.62 && (deviation <= 350 || hit.rest >= 0.8);
    path[i] = {
      start: Math.abs(start - lines[i].a) < 15 ? lines[i].a : start,
      found: !!hit,
      strong,
    };
    index = parent;
  }
  return path;
}

// Fill only unmarked text. Existing enhanced LRC and hand-edited morae
// keep their exact times relative to the line.
function snap(row: AlignmentRow, line: Line, audio: Features) {
  if (line.cues?.length || line.ruby?.some((r) => r.beats?.length))
    return { line, hits: 0 };
  const t = tracks(line, row.parts, audio.duration);
  const edges = t.edges.slice();
  let hits = 0;
  for (let i = 1; i < edges.length - 1; i++) {
    const n = edges[i];
    const reach = Math.min(
      230,
      Math.round(0.45 * Math.min(n - t.edges[i - 1], t.edges[i + 1] - n)),
    );
    if (reach < 20) continue;
    let best = 0.24;
    for (const p of near(audio.attacks, n, reach)) {
      const score = p.strength - (0.16 * Math.abs(p.ms - n)) / reach;
      if (score > best) {
        edges[i] = p.ms;
        best = score;
      }
    }
    if (best > 0.24) hits++;
  }
  if (!hits) return { line, hits: 0 };
  const cues = t.offsets.map((off, i): [number, number] => [
    off,
    edges[i] - line.a,
  ]);
  return { line: { ...line, cues }, hits };
}

export function preview(
  rows: AlignmentRow[],
  audio: Features,
  guesses: Suggestion[],
  first: number,
  enabled: Set<number>,
  words: boolean,
  videoDuration: number,
  rigid = false,
): Change[] {
  const limit = Math.min(audio.duration, videoDuration || Infinity);
  const changes: Change[] = [];
  const starts = guesses.map((g, i) =>
    enabled.has(i) ? g.start : rows[first + i].line.a,
  );
  for (let i = 0; i < guesses.length; i++) {
    const n = first + i,
      row = rows[n],
      old = row.line,
      g = guesses[i];
    const prior = changes.at(-1)?.next ?? rows[n - 1]?.line;
    const after = rows[n + 1]?.line;
    const nextStart = starts[i + 1] ?? after?.a ?? limit;
    const a = starts[i];
    const selected = enabled.has(i);
    const protectedTimes = !!(
      rigid ||
      old.cues?.length ||
      old.ruby?.some((r) => r.beats?.length)
    );
    let reason = g.strong
      ? "起音明显"
      : g.found
        ? "建议复听"
        : "未找到明显起音";
    let next = old,
      hits = 0,
      blocked = false;
    if (selected) {
      const natural = old.b
        ? old.b + a - old.a
        : Math.min(nextStart, tracks(old, row.parts, limit).end + a - old.a);
      let b =
        old.b && old.b === after?.a && !protectedTimes ? nextStart : natural;
      if (!protectedTimes) {
        b = Math.min(limit, nextStart, b);
        const tail = audio.ends.findLast(
          (end) => end <= b && end >= b - 1600 && end >= a + 300,
        );
        if (
          tail &&
          b - tail >= 120 &&
          !near(audio.attacks, (tail + b) / 2, (b - tail) / 2 - 1).length
        )
          b = tail;
      }
      if (
        a < 0 ||
        a >= limit ||
        b > limit ||
        b <= a ||
        (protectedTimes && a + (old.cues?.at(-1)?.[1] ?? 0) > b)
      ) {
        blocked = true;
        reason = "超出音频或视频范围";
      } else if ((prior && (a <= prior.a || a < prior.b)) || b > nextStart) {
        blocked = true;
        reason = "与相邻句冲突";
      } else if (protectedTimes && !old.b && a === old.a) {
        reason = "保留已有打点";
      } else {
        next = {
          ...old,
          a,
          b: rigid && !old.b ? 0 : old.b || g.found ? b : old.b,
        };
        if (words && !protectedTimes && b > a) {
          const result = snap(row, next, audio);
          hits = result.hits;
          next = result.line;
        }
        if (!g.found && a === old.a && !hits && b === natural) next = old;
        if (rigid) reason = "整段平移";
        else if (protectedTimes) reason = "保留已有打点";
        else if (hits) reason = "对齐 " + hits + " 个字界";
      }
    }
    const changed = old.a !== next.a || old.b !== next.b || hits > 0;
    changes.push({ line: old, next, changed, reason, hits, blocked });
  }
  return changes;
}
