import { blocks } from "./reading/ruby.ts";
import { tracks } from "./lyrics/timeline.ts";
import type { Line, Token } from "./types.ts";
import type { fragmentTrack, Interval, Span } from "./fragment.ts";

type Track = NonNullable<ReturnType<typeof fragmentTrack>>;
type Unit = Interval & {
  kana: string;
  from: number;
  to: number;
  hint?: string;
  estimated: boolean;
};
const small = /^[ゃゅょぁぃぅぇぉゎ]$/;
const hira = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
const particles = new Map([
  ["は", "わ"],
  ["へ", "え"],
  ["を", "お"],
]);

function advice(kana: string, prev: string) {
  if (kana === "っ") return "促音 · 留出一拍再接下一个辅音，不读成「つ」。";
  if (kana === "ん") return "拨音 · 鼻音占一拍，别急着滑到下一个音。";
  if (kana === "ー") return "长音 · 延续前面的元音，再保持一拍。";
  if (/[ゃゅょ]/.test(kana)) return "拗音 · 大小假名一起读，只占一拍。";
  if (kana.length > 1) return "组合音 · 小假名和前一个音合成一拍。";
  if (
    (kana === "う" &&
      /[うくぐすずつづぬふぶぷむゆるゅおこごそぞとどのほぼぽもよろょ]$/.test(
        prev,
      )) ||
    (kana === "い" && /[えけげせぜてでねへべぺめれ]$/.test(prev))
  )
    return "长音提示 · 这里可能延长前一个元音。听原唱，留意是否分开唱。";
}

export function pronunciation(
  line: Line,
  tokens: Token[],
  track: Track,
  span: Span,
  custom?: Interval,
) {
  const start = Math.min(span.from, span.to),
    end = Math.max(span.from, span.to) + 1;
  const { whole, lead } = track;
  const { parts, offsets, chars, sounds } = tracks(
    line,
    blocks(line, tokens),
    whole.b + lead,
  );
  const units: Unit[] = [];
  const particle = new Map<number, string>();
  let offset = 0;
  if (tokens.map((t) => t[0]).join("") === line.jp)
    for (const t of tokens) {
      const spoken = particles.get(t[0]);
      if (spoken && t[3] === "助詞") particle.set(offset, spoken);
      offset += t[0].length;
    }
  let sound = 0,
    from = 0;
  for (const part of parts) {
    const to = offsets.indexOf(part.end, from);
    if (to < 0) return undefined;
    if (part.reading) {
      while (
        sound < sounds.length &&
        sounds[sound].point.block === part.start
      ) {
        const beat = sounds[sound++];
        const kana = hira(beat.label);
        if (!/^[ぁ-ゖー]+$/.test(kana)) continue;
        units.push({
          kana,
          from,
          to,
          a: beat.start - lead,
          b: beat.end - lead,
          estimated:
            !track.exact[from] ||
            !track.exact[to] ||
            (kana !== hira(part.reading) &&
              (!part.beats?.length ||
                part.beats.at(-1)! >= chars[to - 1].end - chars[from].start)),
        });
      }
    } else {
      for (let i = from; i < to; i++) {
        const char = chars[i],
          kana = hira(char.label),
          prev = units.at(-1);
        if (!/^[ぁ-ゖー]$/.test(kana)) continue;
        if (
          small.test(kana) &&
          prev &&
          prev.to === i &&
          !/[っんー]/.test(prev.kana)
        ) {
          prev.kana += kana;
          prev.b = char.end - lead;
          prev.to = i + 1;
          prev.estimated = !track.exact[prev.from] || !track.exact[i + 1];
          continue;
        }
        const spoken = particle.get(offsets[i]);
        units.push({
          kana: spoken ?? kana,
          from: i,
          to: i + 1,
          a: char.start - lead,
          b: char.end - lead,
          hint: spoken
            ? "助词 · 「" + kana + "」在这里读作「" + spoken + "」。"
            : undefined,
          estimated: !track.exact[i] || !track.exact[i + 1],
        });
      }
    }
    from = to;
  }
  const beats = units.filter((u) => u.from < end && u.to > start);
  if (!beats.length) return;
  // A partial selection cannot split a compound reading or a contracted sound.
  const left = Math.min(start, beats[0].from),
    right = Math.max(end, beats.at(-1)!.to);
  const expanded = left !== start || right !== end;
  const a = Math.max(
    whole.a,
    left === start && custom ? custom.a : chars[left].start - lead,
  );
  const b = Math.min(
    whole.b,
    right === end && custom ? custom.b : chars[right - 1].end - lead,
  );
  const known = new Set<number>();
  for (const [i, u] of beats.entries()) {
    const prev = beats[i - 1];
    if (!u.hint)
      u.hint = advice(
        u.kana,
        prev && (prev.to === u.from || prev.from === u.from) ? prev.kana : "",
      );
    for (let j = u.from; j < u.to; j++) known.add(j);
    u.a = Math.max(a, u.a);
    u.b = Math.min(b, u.b);
  }
  const missing = chars
    .slice(left, right)
    .some((c, i) => /[\p{L}\p{N}]/u.test(c.label) && !known.has(left + i));
  const audible = beats.filter((u) => u.b > u.a);
  return {
    a,
    b,
    beats: audible,
    expanded,
    missing,
    estimated: audible.some((u) => u.estimated),
    text: line.jp.slice(offsets[left], offsets[right]),
  };
}

// Targets and tap offsets are real milliseconds at the selected speed.
export function tapResult(
  targets: number[],
  hits: (number | null)[],
  time: number,
) {
  let closest = -1,
    distance = Infinity;
  for (let i = 0; i < targets.length; i++) {
    const delta = Math.abs(time - targets[i]);
    if (delta < distance) {
      closest = i;
      distance = delta;
    }
  }
  if (closest < 0 || hits[closest] != null) return hits;
  const t = targets[closest];
  const tolerance = Math.min(
    180,
    (t - (targets[closest - 1] ?? -Infinity)) / 2,
    ((targets[closest + 1] ?? Infinity) - t) / 2,
  );
  if (distance > tolerance) return hits;
  const next = hits.slice();
  next[closest] = Math.round(time - t);
  return next;
}
