import type { SavedTerm } from "../../domain/types";
import { bounds } from "../../domain/practice";
import { InteractiveSentence, selectable } from "./InteractiveSentence";
import { WordDetail } from "./WordDetail";
import { ReadingEditor } from "./ReadingEditor";
import { AnalysisDialog } from "../analysis/AnalysisDialog";
import { analyzedTokens } from "../../domain/reading/analysis.ts";
import { blocks } from "../../domain/reading/ruby.ts";
import { useMemo, useState, useRef, useEffect } from "react";
import {
  AudioLines,
  ChevronDown,
  Lock,
  Pencil,
  Repeat1,
  Sparkles,
  Volume2,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { clock, type Line, type Version } from "../../domain/model.ts";
import { useTokens } from "./Furigana.tsx";
import {
  describe,
  studyTokens,
  verbParts,
  type Token,
} from "../../domain/reading/study.ts";
import { ReadingPanel, WordTools, type ReadingProps } from "./ReadingPanel";
import "./study.css";
import { useReadingLayout } from "../settings/reading-layout";
import { useProfile } from "../settings/ai-profile";

type Props = Omit<ReadingProps, "enter" | "listen"> & {
  preview: "word" | "line" | null;
  locked: boolean;
  setLock: (
    mode: "manual" | "word" | "close" | "follow",
    target?: Line,
  ) => void;
  listen: (a: number, b: number, kind?: "word" | "line") => boolean;
  stopSample: () => void;
  toggleLoop: (target: Line) => boolean;
  loop: boolean;
  importLyrics: () => void;
  saveAll: (lines: Line[]) => Promise<boolean>;
  enter: (v: Version, l: Line, from: Line, offset: number) => void;
  targetTerm?: SavedTerm;
  consumeTerm: () => void;
  returnOffset?: number;
  returnToLine?: () => void;
  lookup: { current: ((offset: number) => void) | null };
  v: Version;
  focus?: Line;
  pause: () => void;
  jump: (l: Line) => void;
  change: (l: Line) => Promise<boolean>;
};
export function Study({
  locked,
  setLock,
  preview,
  listen,
  stopSample,
  toggleLoop,
  loop,
  importLyrics,
  saveAll,
  lookup,
  v,
  focus,
  pause,
  jump,
  change,
  enter,
  returnToLine,
  returnOffset,
  targetTerm,
  consumeTerm,
  ...reading
}: Props) {
  const lines = v.lines.filter((l) => l.jp.trim());
  const line = focus?.jp
    ? focus
    : (lines.find((l) => l.a >= (focus?.a ?? 0)) ?? lines.at(-1));
  const [editing, setEditing] = useState<{ line: Line; tokens: Token[] }>();
  const [dialog, setDialog] = useState<"manual" | "api" | null>(null);
  const analysis = line?.analysis;
  const { tokens: local, failed } = useTokens(analysis ? "" : (line?.jp ?? ""));
  const original = useMemo(
    () => (analysis ? analyzedTokens(analysis) : local),
    [analysis, local],
  );
  const annotated = useMemo(() => {
    if ((!line?.ruby?.length && !line?.kana) || !original) return original;
    const parts = blocks(line, original);
    let offset = 0;
    return original.map((word): Token => {
      const start = offset;
      offset += word[0].length;
      const group = parts.filter((p) => p.start >= start && p.end <= offset);
      if (
        !group.some((p) => (p.source || line.kana) && p.reading) ||
        group.map((p) => p.base).join("") !== word[0]
      )
        return word;
      const t: Token = Object.assign([...word] as Token, {
        detail: word.detail,
      });
      t[1] = group.map((p) => p.reading || p.base).join("");
      return t;
    });
  }, [original, line]);
  const [split, setSplit] = useState(false);
  const whole = useMemo(
    () => (analysis ? annotated : annotated && studyTokens(annotated)),
    [analysis, annotated],
  );
  const parts = useMemo(
    () => whole?.flatMap((t) => verbParts(t) ?? [t]),
    [whole],
  );
  const canSplit = parts?.length !== whole?.length;
  const tokens = split && canSplit ? parts : whole;
  const [card, open] = useState<{
    index: number;
    id: string;
    replay: number;
  }>();
  const { layout, toggle } = useReadingLayout();
  const [warning, warn] = useState("");
  const trigger = useRef<HTMLElement | null>(null);
  const selected = card && card.id === line?.id ? card.index : -1;
  const word = tokens?.[selected];
  const choices = useMemo(() => tokens?.filter(selectable) ?? [], [tokens]);
  const position = word ? choices.indexOf(word) : -1;
  const [profile] = useProfile("DeepSeek");
  useEffect(() => {
    lookup.current = (offset) => {
      if (!line) return;
      let start = 0;
      for (const token of tokens ?? []) {
        start += token[0].length;
        if (offset < start) {
          if (token[3] !== "記号" && token[0].trim()) {
            show(token);
          }
          return;
        }
      }
    };
    return () => {
      lookup.current = null;
    };
  }, [tokens, line, card]);
  const content = useRef<HTMLDivElement>(null);
  const sentence = useRef<HTMLDivElement>(null);
  const restoreOffset = useRef(returnOffset);
  useEffect(() => {
    if (restoreOffset.current === undefined || !tokens) return;
    const offset = restoreOffset.current;
    restoreOffset.current = undefined;
    let end = 0;
    const index = tokens.findIndex((t) => (end += t[0].length) > offset);
    sentence.current
      ?.querySelector<HTMLButtonElement>('[data-token="' + index + '"]')
      ?.focus({ preventScroll: true });
  }, [tokens]);
  useEffect(() => {
    content.current?.scrollTo(0, 0);
    warn("");
    open(undefined);
    setLock("close");
  }, [line?.id]);

  useEffect(() => {
    if (!targetTerm || !tokens) return;
    const match = (t: Token) =>
      t[0] === targetTerm.surface && describe(t).base === targetTerm.base;
    const token = tokens.find(match);
    if (!token && !split && canSplit && parts?.some(match)) {
      setSplit(true);
      return;
    }
    consumeTerm();
    if (token) show(token);
    else warn("原句的分词已变化，请在原句中重新选词。");
  }, [tokens, targetTerm]);

  function dismiss(restore = true) {
    if (!card) return;
    stopSample();
    open(undefined);
    setLock("close");
    if (restore) {
      const previous = trigger.current;
      requestAnimationFrame(() => previous?.focus({ preventScroll: true }));
    }
  }
  function navigate(target: Line) {
    dismiss(false);
    warn("");
    jump(target);
  }
  if (!line)
    return (
      <div className="studyEmpty">
        <p>添加日文歌词后，就能逐句精读和试听单词。</p>
        <button onClick={importLyrics}>前往练歌模式导入歌词</button>
      </div>
    );
  const i = lines.indexOf(line);
  const timing = bounds(v.lines, line, v.lyricLeadMs ?? 0, reading.duration);
  function playLine() {
    if (!timing) return warn("本句没有有效的起止时间，请在编辑模式检查。");
    warn(
      listen(timing.a, timing.b, "line")
        ? ""
        : "请先加载视频，B 站需连接播放器扩展。",
    );
  }
  function show(t: Token) {
    if (!line || !tokens) return;
    const index = tokens.indexOf(t);
    if (index < 0) return;
    if (!card && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement;
    stopSample();
    warn("");
    setLock("word", line);
    open((before) => ({
      index,
      id: line.id,
      replay: (before?.replay ?? 0) + 1,
    }));
  }
  function changeWord(direction: number) {
    const next = choices[position + direction];
    if (next) show(next);
  }
  function goToPart(part: "words" | "grammar") {
    dismiss(false);
    if (!layout[part]) toggle(part);
    requestAnimationFrame(() => {
      const box = content.current;
      const el = box?.querySelector('[data-part="' + part + '"]');
      if (box && el)
        box.scrollTop +=
          el.getBoundingClientRect().top - box.getBoundingClientRect().top;
    });
  }
  const stored =
    word &&
    line.terms?.find(
      (t) => t.base === describe(word).base && t.surface === word[0],
    );
  return (
    <div
      className="study"
      onKeyDown={(e) => {
        if (
          e.isDefaultPrevented() ||
          e.nativeEvent.isComposing ||
          e.altKey ||
          e.metaKey ||
          e.ctrlKey ||
          e.shiftKey
        )
          return;
        const target = e.target as HTMLElement;
        if (target.closest("input,textarea,select,dialog,[contenteditable]"))
          return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          const direction = e.key === "ArrowDown" ? 1 : -1;
          if (target.closest(".wordCard") && word) {
            e.preventDefault();
            changeWord(direction);
          } else if (target.closest(".wordRow,.sentenceTokens")) {
            const selector = target.closest(".wordRow")
              ? ".wordRow"
              : "[data-token]";
            const items = Array.from(
              e.currentTarget.querySelectorAll<HTMLElement>(selector),
            );
            const index = items.indexOf(
              target.closest(selector) as HTMLElement,
            );
            e.preventDefault();
            items[index + direction]?.focus();
          }
        } else if (e.key === "Enter" && word && target.matches(".wordCard")) {
          e.preventDefault();
          show(word);
        }
      }}
    >
      <div ref={sentence} className="studySentence">
        {returnToLine && (
          <button className="link" onClick={returnToLine}>
            返回上一句精读
          </button>
        )}
        <div className="studyNavigator">
          <button
            aria-label="上一句"
            disabled={!i}
            onClick={() => navigate(lines[i - 1])}
          >
            <ChevronLeft />
          </button>
          <button
            className="sentenceIndex"
            title="回到句首"
            onClick={() => navigate(line)}
          >
            <strong>
              {i + 1} / {lines.length}
            </strong>
            <time>{clock(line.a)}</time>
          </button>
          <button
            aria-label="下一句"
            disabled={i === lines.length - 1}
            onClick={() => navigate(lines[i + 1])}
          >
            <ChevronRight />
          </button>
          <button
            className="readTool"
            aria-label="编辑精读"
            title="编辑精读"
            disabled={!whole?.length}
            onClick={() => {
              dismiss(false);
              pause();
              setEditing({ line, tokens: whole! });
            }}
          >
            <Pencil />
            <span>编辑精读</span>
          </button>
          <button
            className="readTool"
            aria-label="整曲 AI 解析"
            title="整曲 AI 解析"
            onClick={() => {
              dismiss(false);
              pause();
              setDialog(profile.key ? "api" : "manual");
            }}
          >
            <Sparkles />
            <span>整曲 AI 解析</span>
          </button>
          <button
            className="lockReading"
            aria-label={locked ? "恢复跟随" : "锁定本句"}
            aria-pressed={locked}
            title={locked ? "恢复跟随播放" : "锁定本句，播放时保持当前精读内容"}
            onClick={() => {
              if (locked) {
                if (card) dismiss(false);
                else stopSample();
                if (loop) toggleLoop(line);
              }
              setLock(locked ? "follow" : "manual", line);
            }}
          >
            {locked ? <Lock /> : <AudioLines />}
            <span>{locked ? "已锁定" : "跟随播放"}</span>
          </button>
        </div>
        <div className="sentenceText">
          {tokens ? (
            <InteractiveSentence
              line={line}
              tokens={tokens}
              show={show}
              selected={selected}
            />
          ) : (
            <div className="sentenceTokens" lang="ja">
              {line.jp}
            </div>
          )}
          {layout.sentence && (line.zh || analysis?.zh) && (
            <p className="sentenceZh">{line.zh || analysis?.zh}</p>
          )}
          {!tokens && (
            <small>{failed ? "本地词典加载失败，请刷新。" : "正在分词…"}</small>
          )}
        </div>
        <div className="sentenceActions">
          <button
            className="listenLine"
            aria-label="听整句"
            data-playing={preview === "line"}
            onClick={playLine}
          >
            <Volume2 />
            {preview === "line" ? "试听中" : "听整句"}
          </button>
          <button
            aria-label={loop ? "停止循环" : "循环本句"}
            aria-pressed={loop}
            onClick={() =>
              warn(
                toggleLoop(line)
                  ? ""
                  : !timing
                    ? "本句没有有效的起止时间，请在编辑模式检查。"
                    : "请先加载视频，B 站需连接播放器扩展。",
              )
            }
          >
            <Repeat1 />
            {loop ? "停止循环" : "循环本句"}
          </button>
        </div>
        {warning && (
          <small role="status" className="readingWarning">
            {warning}
          </small>
        )}
      </div>
      {editing && (
        <ReadingEditor
          {...editing}
          save={change}
          close={() => setEditing(undefined)}
        />
      )}
      {dialog && (
        <AnalysisDialog
          initialApi={dialog === "api"}
          versionKey={v.key}
          lines={lines}
          all={v.lines}
          versions={
            reading.songs.find((s) => s.id === reading.songId)!.versions
          }
          save={saveAll}
          close={() => setDialog(null)}
        />
      )}
      <div className="studyWorkspace">
        <div className="studyPages" inert={!!word} aria-hidden={!!word}>
          <div className="readingJump">
            <button
              className="readingHeading"
              aria-expanded={layout.sentence}
              title="展开或收起译文和句子解析"
              onClick={() => {
                toggle("sentence");
                content.current?.scrollTo(0, 0);
              }}
            >
              整句精读
              <ChevronDown />
            </button>
            <button onClick={() => goToPart("words")}>单词</button>
            <button onClick={() => goToPart("grammar")}>语法</button>
            {canSplit && (
              <label className="autoPause">
                <input
                  type="checkbox"
                  checked={split}
                  onChange={(e) => setSplit(e.target.checked)}
                />
                拆分复合动词
              </label>
            )}
          </div>
          <div ref={content} className="studyContent">
            {tokens && (
              <ReadingPanel
                layout={layout}
                toggle={toggle}
                change={change}
                duration={reading.duration}
                line={line}
                tokens={tokens}
                show={show}
              />
            )}
          </div>
        </div>
        {word && card && tokens && (
          <WordDetail
            key={line.id + ":" + selected}
            token={word}
            tokens={tokens}
            show={show}
            position={position}
            total={choices.length}
            move={changeWord}
            stored={stored}
            close={() => dismiss()}
            save={(term) =>
              change({
                ...line,
                terms: [
                  ...(line.terms ?? []).filter((t) => t !== stored),
                  term,
                ],
              })
            }
          >
            <WordTools
              {...reading}
              listen={listen}
              replay={card.replay}
              playing={preview === "word"}
              enter={(version, l) => {
                dismiss(false);
                enter(
                  version,
                  l,
                  line,
                  tokens
                    .slice(0, selected)
                    .reduce((offset, t) => offset + t[0].length, 0),
                );
              }}
              line={line}
              tokens={tokens}
              token={word}
              lead={v.lyricLeadMs ?? 0}
              change={change}
              pause={pause}
            />
          </WordDetail>
        )}
      </div>
    </div>
  );
}
