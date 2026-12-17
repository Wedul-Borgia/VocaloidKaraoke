import { memo, useEffect, useState } from "react";
import { annotate, kanji, type Word } from "./reading-parts.ts";
import type { CSSProperties } from "react";
import type { Line } from "./model.ts";
import type { Part } from "./reading-parts.ts";
import { glyphs, timings } from "./karaoke.ts";

function color(text: string, start: number, end: number, key: number) {
  return (
    <span
      key={key}
      className="sung-char"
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
  let i = 0;
  return parts.map(({ base, reading }, index) => {
    const first = edges[i];
    const body = glyphs(base).map((c, j) => {
      const start = edges[i++];
      return color(c, start, edges[i], j);
    });
    return kana && reading ? (
      <ruby key={index}>
        <span>{body}</span>
        <rt>{color(reading, first, edges[i], 0)}</rt>
      </ruby>
    ) : (
      <span key={index}>{body}</span>
    );
  });
}
const cache = new Map<string, Word[]>();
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
  const w = new Worker("/readings.js");
  w.onerror = fail;
  w.onmessage = ({ data }) => {
    if (data.failed) {
      fail();
      return;
    }
    cache.set(data.text, data.words);
    notify(data.text);
  };
  return w;
}
export const Furigana = memo(function Furigana({
  text,
  manual = "",
  warn = false,
  line,
  duration = 0,
  kana = true,
}: {
  text: string;
  manual?: string;
  warn?: boolean;
  line?: Line;
  duration?: number;
  kana?: boolean;
}) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!kanji.test(text) || cache.has(text) || failed) return;
    const update = () => refresh((n) => n + 1);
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
  }, [text]);
  const parts = annotate(text, cache.get(text) ?? [], manual);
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
