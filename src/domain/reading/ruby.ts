import type { Ruby } from "../types.ts";
export type { Ruby } from "../types.ts";
import type { Line } from "../model.ts";
import type { Token } from "./study.ts";
import { annotate, type Part } from "./reading-parts.ts";
import { glyphs } from "../lyrics/karaoke.ts";

export type Block = Part & {
  start: number;
  end: number;
  source?: Ruby["source"];
};

export const alternatives = new Map(
  Object.entries({
    二人: ["ふたり", "ににん"],
    一人: ["ひとり", "いちにん"],
    明日: ["あした", "あす", "みょうにち"],
    今日: ["きょう", "こんにち"],
    昨日: ["きのう", "さくじつ"],
    永遠: ["えいえん", "とわ"],
    未来: ["みらい", "あした"],
    時間: ["じかん", "とき"],
    運命: ["うんめい", "さだめ"],
    空: ["そら", "から", "くう"],
    人: ["ひと", "にん", "じん"],
    私: ["わたし", "わたくし"],
    心: ["こころ", "しん"],
    世界: ["せかい", "よのなか"],
    瞬間: ["しゅんかん", "とき"],
  }),
);

// IPADIC often splits a numeral from the counter. Respect compound words.
export function lyricTokens(words: Token[]) {
  const out: Token[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i],
      next = words[i + 1]?.[0];
    if (
      /^[一二]$/.test(w[0]) &&
      (next === "人" || next === "人組") &&
      !/[〇零一二三四五六七八九十百千万億\d０-９第何数]$/u.test(
        out.at(-1)?.[0] ?? "",
      ) &&
      !/^(三脚|称|前|力|羽織)$/.test(words[i + 2]?.[0] ?? "")
    ) {
      const base = w[0] + "人";
      out.push([
        base,
        w[0] === "二" ? "フタリ" : "ヒトリ",
        base,
        "名詞",
        "",
        "",
      ]);
      if (next === "人組") out.push(["組", "グミ", "組", "名詞", "", ""]);
      i++;
    } else out.push(w);
  }
  return out;
}

export function blocks(
  line: Pick<Line, "jp" | "kana" | "ruby">,
  words: Token[],
): Block[] {
  const result: Block[] = [];
  let at = 0;
  const auto = annotate(line.jp, words, line.kana).map((p) => ({
    ...p,
    start: at,
    end: (at += p.base.length),
  }));
  let cursor = 0;
  function until(limit: number) {
    for (const p of auto) {
      const start = Math.max(cursor, p.start),
        end = Math.min(limit, p.end);
      if (start < end)
        result.push(
          start === p.start && end === p.end
            ? p
            : { base: line.jp.slice(start, end), start, end },
        );
    }
  }
  for (const r of line.ruby ?? []) {
    until(r.start);
    result.push({ ...r, base: line.jp.slice(r.start, r.end) });
    cursor = r.end;
  }
  until(line.jp.length);
  return result;
}

export function replaceRuby(
  line: Line,
  start: number,
  end: number,
  add?: Ruby,
): Line {
  const ruby = (line.ruby ?? []).filter(
    (r) => r.end <= start || r.start >= end,
  );
  if (add) ruby.push(add);
  return {
    ...line,
    ruby: ruby.length ? ruby.sort((a, b) => a.start - b.start) : undefined,
  };
}

export function mora(s: string) {
  return s.match(/.[ぁぃぅぇぉゃゅょァィゥェォャュョ]*/gu) ?? [];
}
export function validRuby(jp: string, items: Ruby[]) {
  if (!Array.isArray(items)) return false;
  let offset = 0,
    end = 0;
  const boundaries = new Set([
    0,
    ...glyphs(jp).map((c) => (offset += c.length)),
  ]);
  return items.every((r) => {
    if (
      !r ||
      !boundaries.has(r.start) ||
      !boundaries.has(r.end) ||
      r.start < end ||
      r.end <= r.start ||
      !["file", "manual", "ai"].includes(r.source) ||
      typeof r.reading !== "string" ||
      /[\r\n]/.test(r.reading)
    )
      return false;
    end = r.end;
    return (
      r.beats === undefined ||
      (Array.isArray(r.beats) &&
        r.beats.length === mora(r.reading).length - 1 &&
        r.beats.every(
          (n, i) => Number.isSafeInteger(n) && n > (r.beats![i - 1] ?? 0),
        ))
    );
  });
}
