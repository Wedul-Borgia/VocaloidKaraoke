import { analyzedTokens } from "./analysis.ts";
import { describe, studyTokens, verbParts, type Token } from "./study.ts";
import { blocks, mora } from "./ruby.ts";
import { tracks } from "../lyrics/timeline.ts";
import type { Line, Song } from "../model.ts";

export function phrases(line: Line, tokens: Token[], duration: number) {
  const { edges, offsets } = tracks(line, blocks(line, tokens), duration);
  const rows: {
    token: Token;
    surface: string;
    reading: string;
    start: number;
    end: number;
    from: number;
    to: number;
  }[] = [];
  let offset = 0;
  for (const [i, t] of tokens.entries()) {
    const start = offset;
    offset += t[0].length;
    if (t[3] === "記号" || !t[0].trim()) continue;
    const prev = rows.at(-1);
    const attach =
      !t.detail &&
      !prev?.token.detail &&
      prev &&
      ["動詞", "形容詞"].includes(prev.token[3]) &&
      tokens[i - 1]?.[3] !== "記号" &&
      tokens[i - 1]?.[0].trim() &&
      (t[3] === "助動詞" ||
        (t[3] === "助詞" && ["て", "で"].includes(t[0])) ||
        (t[3] === "動詞" &&
          ["て", "で"].includes(tokens[i - 1][0]) &&
          ["いる", "しまう", "みる"].includes(t[2])));
    const reading =
      describe(t).reading || (/^[ぁ-んー]+$/.test(t[0]) ? t[0] : "");
    const end = edges[offsets.indexOf(offset)];
    if (attach) {
      prev.surface += t[0];
      prev.reading = prev.reading && reading ? prev.reading + reading : "";
      prev.end = end;
      prev.to = offset;
    } else
      rows.push({
        token: t,
        from: start,
        to: offset,
        surface: t[0],
        reading,
        start: edges[offsets.indexOf(start)],
        end,
      });
  }
  return rows;
}

export function pronunciation(reading: string) {
  const beats = mora(reading);
  const tips: string[] = [];
  if (reading.includes("っ"))
    tips.push("促音「っ」占一拍，短暂停住再发下一个音。");
  if (/[ゃゅょ]/.test(reading)) tips.push("拗音与前一个假名合成一拍。");
  if (reading.includes("ん")) tips.push("拨音「ん」占一拍，别急着接下一个音。");
  if (reading.includes("ー")) tips.push("长音符「ー」延长前一个元音一拍。");
  return { beats, tips };
}

export function sameWord(a: Token, b: Token) {
  return a[3] === b[3] && describe(a).base === describe(b).base;
}

export async function examples(
  songs: Song[],
  current: string,
  word: Token,
  read: (s: string) => Promise<Token[]>,
  signal: AbortSignal,
) {
  const found: {
    song: Song;
    version: Song["versions"][number];
    line: Line;
    match: string;
  }[] = [];
  const seen = new Set<string>();
  for (const song of songs) {
    if (song.id === current) continue;
    for (const version of song.versions) {
      for (const line of version.lines) {
        if (signal.aborted) return [];
        const text = line.jp.trim();
        if (!text || seen.has(text)) continue;
        seen.add(text);
        const hit = (
          line.analysis
            ? analyzedTokens(line.analysis)
            : studyTokens(await read(line.jp))
        )
          .flatMap((t) => [t, ...(verbParts(t) ?? [])])
          .find((t) => sameWord(t, word));
        if (hit) found.push({ song, version, line, match: hit[0] });
        if (found.length === 6) return found;
      }
    }
  }
  return found;
}
