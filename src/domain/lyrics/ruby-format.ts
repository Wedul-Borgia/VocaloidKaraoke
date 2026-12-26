import { clock, time, lrc, type Line } from "../model.ts";
import { glyphs, timings } from "./karaoke.ts";
import { mora, validRuby, type Block, type Ruby } from "../reading/ruby.ts";
const stamp = /\[(\d{1,5}:[0-5]\d):(\d\d)\]/g;
function ms(s: string) {
  const tag = [...s.matchAll(stamp)][0];
  if (tag) return time(tag[1] + "." + tag[2]);
  const basic = s.match(/\[(\d{1,5}:[0-5]\d(?:\.\d{1,3})?)\]/);
  return basic ? time(basic[1]) : undefined;
}
function tag(n: number) {
  const t = Math.round(n / 10) * 10;
  return "[" + clock(t) + ":" + String((t % 1000) / 10).padStart(2, "0") + "]";
}
function parseRule(row: string) {
  const [base, sound = "", from = "", to = ""] = row
    .slice(row.indexOf("=") + 1)
    .split(",")
    .map((x) => x.replaceAll("&#44;", ","));
  if (!base || sound === undefined) return;
  const reading = sound.replace(stamp, "");
  const beats = [...sound.matchAll(stamp)].map((t) => ms(t[0])!);
  return {
    base,
    reading,
    beats:
      beats.length === mora(reading).length - 1 && beats.length
        ? beats
        : undefined,
    from: ms(from) ?? 0,
    to: ms(to) ?? Infinity,
  };
}

export function parseRuby(text: string) {
  const rules: ReturnType<typeof parseRule>[] = [];
  const ends = new Map<number, number>();
  const body: string[] = [];
  for (const row of text.split(/\r?\n/)) {
    if (/^@Ruby\d+\s*=/i.test(row.trim())) {
      rules.push(parseRule(row.trim()));
      continue;
    }
    let start: number | undefined;
    const normalized = row.replace(stamp, (_, mmss, cs) => {
      const t = mmss + "." + cs;
      if (start === undefined) {
        start = time(t);
        return "[" + t + "]";
      }
      return "<" + t + ">";
    });
    if (start !== undefined) {
      const end = ms(row.trimEnd().slice(row.lastIndexOf("[")));
      if (end !== undefined && end > start && row.trimEnd().endsWith("]"))
        ends.set(start, end);
      if (!row.replace(stamp, "").trim()) ends.set(start, start);
    }
    body.push(normalized);
  }
  const lines = lrc(body.join("\n"));
  const shift = Number(text.match(/^@Offset=([+-]?\d+)\s*$/im)?.[1] ?? 0);
  const valid = rules
    .filter((r) => !!r)
    .reverse()
    .sort((a, b) => b.base.length - a.base.length);
  for (const l of lines) {
    const end = ends.get(l.a);
    if (end && end > l.a) l.b = end;
    else if (!l.b) l.b = [...ends.keys()].find((n) => n > l.a) ?? 0;
    const positions = new Map<number, number>();
    let cursor = 0;
    const edges = timings([{ base: l.jp }], l, 0);
    glyphs(l.jp).forEach((c, i) => {
      positions.set(cursor, l.a + edges[i]);
      cursor += c.length;
    });
    const ruby: Ruby[] = [];
    for (const [start, t] of positions) {
      if (start < (ruby.at(-1)?.end ?? 0)) continue;
      const rule = valid.find(
        (r) => t >= r.from && t <= r.to && l.jp.startsWith(r.base, start),
      );
      if (!rule) continue;
      const { base, reading, beats } = rule;
      const r: Ruby = {
        start,
        end: start + base.length,
        reading,
        source: "file",
        beats,
      };
      if (!validRuby(l.jp, [r])) delete r.beats;
      if (validRuby(l.jp, [r])) ruby.push(r);
    }
    if (ruby.length) l.ruby = ruby;
    if (Number.isSafeInteger(shift) && shift) {
      l.a += shift;
      if (l.b) l.b += shift;
    }
  }
  return lines.filter((l) => l.a >= 0);
}

export function serializeRuby(rows: { line: Line; parts: Block[] }[]) {
  const body: string[] = [],
    rules: string[] = [];
  for (const { line, parts } of rows) {
    if (!line.jp.trim()) continue;
    const edges = timings(parts, line, 0);
    let i = 0,
      text = tag(line.a);
    for (const p of parts) {
      const from = line.a + edges[i];
      for (const c of glyphs(p.base)) text += c + tag(line.a + edges[++i]);
      if (!p.reading && !p.source) continue;
      const to = line.a + edges[i];
      const beats = (p.beats?.at(-1) ?? 0) < to - from ? p.beats : undefined;
      const sound = mora(p.reading ?? "")
        .map((c, j) => c + (beats?.[j] ? tag(beats[j]) : ""))
        .join("");
      const escape = (s: string) => s.replaceAll(",", "&#44;");
      rules.push(
        "@Ruby" +
          (rules.length + 1) +
          "=" +
          escape(p.base) +
          "," +
          escape(sound) +
          "," +
          tag(from) +
          "," +
          tag(to),
      );
    }
    body.push(text);
  }
  return [...body, "", ...rules].join("\r\n");
}
