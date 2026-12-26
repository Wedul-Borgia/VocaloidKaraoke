export type Word = [string, string, ...string[]];
export type Part = { base: string; reading?: string; beats?: number[] };
export const kanji = /[\p{Script=Han}々〆]/u;
function hira(s: string) {
  return s
    .normalize("NFC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
}

// Match the kana already present in the surface form, leaving only readings
// belonging to kanji. Use literal anchors for punctuation and Latin text.
export function align(surface: string, reading: string): Part[] | undefined {
  const chunks =
    surface.match(/[\p{Script=Han}々〆]+|[^\p{Script=Han}々〆]+/gu) || [];
  const keepSpaces = /\s/.test(surface) && /\s/.test(reading.trim());
  const normalize = (s: string) =>
    hira(s).replace(/\s+/g, keepSpaces ? " " : "");
  const sounds = normalize(reading.trim());
  const failed = new Set<string>();
  function match(i: number, pos: number): Part[] | undefined {
    if (i === chunks.length) return pos === sounds.length ? [] : undefined;
    const key = i + ":" + pos;
    if (failed.has(key)) return;
    failed.add(key);
    const base = chunks[i];
    if (!kanji.test(base)) {
      const literal = normalize(base);
      if (!sounds.startsWith(literal, pos)) return;
      const rest = match(i + 1, pos + literal.length);
      if (rest) return [{ base }, ...rest];
      return;
    }
    for (let j = pos; j < sounds.length && /[ぁ-ゖー]/.test(sounds[j]); j++) {
      const rest = match(i + 1, j + 1);
      if (rest) return [{ base, reading: sounds.slice(pos, j + 1) }, ...rest];
    }
  }
  return match(0, 0);
}
export function annotate(text: string, words: Word[], manual = ""): Part[] {
  const auto =
    words.map((w) => w[0]).join("") === text
      ? words.flatMap(([base, reading]) =>
          kanji.test(base) && reading
            ? (align(base, reading) ?? [{ base }])
            : [{ base }],
        )
      : [{ base: text }];
  const compact = (s: string) => hira(s).replace(/\s/g, "");
  if (
    !manual.trim() ||
    compact(manual) === compact(auto.map((p) => p.reading ?? p.base).join(""))
  )
    return auto;
  // Without an explicit separator, wait for word boundaries from the dictionary.
  if (
    !/\s/.test(manual.trim()) &&
    /[\p{Script=Han}]\s+[\p{Script=Han}]/u.test(text)
  ) {
    if (!words.length) return auto;
    const sounds = compact(manual);
    let i = 0;
    const split = auto.map((p) => {
      const n = compact(p.reading ?? p.base).length;
      const value = sounds.slice(i, i + n);
      i += n;
      return p.reading ? { ...p, reading: value } : p;
    });
    if (
      compact(split.map((p) => p.reading ?? p.base).join("")) === sounds &&
      split.every((p) => !p.reading || /^[ぁ-ゖー]+$/.test(p.reading))
    )
      return split;
    return auto;
  }
  return align(text, manual) ?? auto;
}
