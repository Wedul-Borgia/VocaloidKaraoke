import { memo, useEffect, useState } from "react";
import type { Token } from "../../domain/reading/study.ts";
import { blocks, lyricTokens, mora } from "../../domain/reading/ruby.ts";
import { kanji } from "../../domain/reading/reading-parts.ts";
import type { CSSProperties } from "react";
import type { Line } from "../../domain/model.ts";
import type { Part } from "../../domain/reading/reading-parts.ts";
import { glyphs, timings } from "../../domain/lyrics/karaoke.ts";

function color(
  text: string,
  start: number,
  end: number,
  key: number,
  offset: number,
) {
  return (
    <span
      key={key}
      className="sung-char"
      data-offset={offset}
      style={
        { "--from": start, "--span": Math.max(1, end - start) } as CSSProperties
      }
    >
      {text}
    </span>
  );
}
function sing(parts: Part[], line: Line, duration: number, kana: boolean) {
  const edges = timings(parts, line, duration);
  let i = 0,
    offset = 0;
  return parts.map(({ base, reading, beats }, index) => {
    const first = edges[i],
      baseOffset = offset;
    const body = glyphs(base).map((c, j) => {
      const start = edges[i++];
      const pos = offset;
      offset += c.length;
      return color(c, start, edges[i], j, pos);
    });
    return kana && reading ? (
      <ruby key={index}>
        <span>{body}</span>
        <rt>
          {beats?.length && beats.at(-1)! < edges[i] - first
            ? mora(reading).map((c, j) =>
                color(
                  c,
                  first + (beats[j - 1] ?? 0),
                  beats[j] ? first + beats[j] : edges[i],
                  j,
                  baseOffset,
                ),
              )
            : color(reading, first, edges[i], 0, baseOffset)}
        </rt>
      </ruby>
    ) : (
      <span key={index}>{body}</span>
    );
  });
}
const cache = new Map<string, Token[]>();
const pending = new Map<string, Set<() => void>>();
let worker: Worker | undefined;
let failed = false;
function notify(text: string) {
  pending.get(text)?.forEach((fn) => fn());
  pending.delete(text);
}
function fail() {
  failed = true;
  worker?.terminate();
  worker = undefined;
  Array.from(pending.keys()).forEach(notify);
}
function start() {
  const w = new Worker("/readings.js?v=2");
  w.onerror = fail;
  w.onmessage = ({ data }) => {
    if (data.failed) {
      fail();
      return;
    }
    cache.set(data.text, lyricTokens(data.words));
    notify(data.text);
  };
  return w;
}
// A mode change remounts the editor but does not invalidate the worker cache.
export function cachedTokens(text: string) {
  return cache.get(text);
}
export function readTokens(text: string): Promise<Token[]> {
  if (!text || failed || cache.has(text))
    return Promise.resolve(cache.get(text) ?? []);
  return new Promise((resolve) =>
    subscribe(text, () => resolve(cache.get(text) ?? [])),
  );
}
function subscribe(text: string, update: () => void) {
  const subscribers = pending.get(text) ?? new Set();
  subscribers.add(update);
  if (!pending.has(text)) {
    pending.set(text, subscribers);
    try {
      worker ??= start();
      worker.postMessage(text);
    } catch {
      fail();
    }
  }
  return () => {
    subscribers.delete(update);
  };
}
export function useTokens(text: string) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!text || cache.has(text) || failed) return;
    return subscribe(text, () => refresh((n) => n + 1));
  }, [text]);
  return { tokens: cache.get(text), failed };
}
export const Furigana = memo(function Furigana({
  text,
  manual = "",
  ruby,
  warn = false,
  line,
  duration = 0,
  kana = true,
}: {
  text: string;
  manual?: string;
  ruby?: Line["ruby"];
  warn?: boolean;
  line?: Line;
  duration?: number;
  kana?: boolean;
}) {
  useTokens(kanji.test(text) ? text : "");
  const parts = blocks(
    line ?? { jp: text, kana: manual, ruby },
    cache.get(text) ?? [],
  );
  return (
    <>
      {line
        ? sing(parts, line, duration, kana)
        : parts.map(({ base, reading }, i) =>
            reading ? (
              <ruby key={i}>
                {base}
                <rt>{reading}</rt>
              </ruby>
            ) : (
              base
            ),
          )}
      {warn && failed && <small>本地注音词典加载失败，请刷新重试。</small>}
    </>
  );
});
