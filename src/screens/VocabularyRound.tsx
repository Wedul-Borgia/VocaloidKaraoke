import { RoundFeedback } from "../features/companion/Feedback";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  RotateCcw,
  BookOpen,
  Headphones,
  CircleCheck,
} from "lucide-react";
import { Player, type Control } from "../features/player/player";
import {
  PreviewButtons,
  startPreview,
  useStudyTokens,
  useWordClip,
  type ListenKind,
  type Preview,
} from "../features/reading/WordPreview";
import { clock } from "../domain/model";
import { bounds } from "../domain/practice";
import type { LineRef } from "../domain/types";
import { describe, termMeaning, type Token } from "../domain/reading/study";
import type { Source } from "./VocabularyScreen";
import "../features/practice/practice.css";
import "./vocabulary-round.css";

type Props = {
  initial: Source[];
  lines: LineRef[];
  daily: boolean;
  next?: () => void;
  saveAnswer: (source: Source, known: boolean) => Promise<boolean>;
  exit: () => void;
};

// Snapshot the order, never write an old song back after a previous answer.
function resolveSource(lines: LineRef[], { s, v, l, term }: Source) {
  const ref = lines.find(
    (x) => x.s.id === s.id && x.v.key === v.key && x.l.id === l.id,
  );
  const saved = ref?.l.terms?.find(
    (t) =>
      t.bookmarked !== false &&
      t.base === term.base &&
      t.surface === term.surface &&
      t.pos === term.pos,
  );
  return ref && saved ? { ...ref, term: saved } : undefined;
}

export default function VocabularyRound({
  initial,
  lines,
  saveAnswer,
  daily,
  next,
  exit,
}: Props) {
  const [queue, setQueue] = useState(initial);
  const [index, advance] = useState(0);
  const [later, defer] = useState<Source[]>([]);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const source = useMemo(
    () =>
      index < queue.length ? resolveSource(lines, queue[index]) : undefined,
    [index, queue, lines],
  );
  const done = index === queue.length;
  const learned = index - later.length;
  async function answer(known: boolean) {
    if (busy.current || !source) return;
    busy.current = true;
    setSaving(true);
    try {
      if (!(await saveAnswer(source, known))) {
        setFailed(true);
        return;
      }
    } catch {
      setFailed(true);
      return;
    } finally {
      busy.current = false;
      setSaving(false);
    }
    if (!known) defer((old) => [...old, source]);
    setFailed(false);
    advance((i) => i + 1);
  }
  function again() {
    setQueue(later);
    defer([]);
    advance(0);
  }
  return (
    <section className="vocabRound" aria-label="生词复习">
      <header className="roundHeader">
        <button className="link" disabled={saving} onClick={exit}>
          <ArrowLeft />
          {daily ? "返回首页" : "返回生词本"}
        </button>
        <div className="roundCount" aria-live="polite">
          <strong>{daily ? "今日生词" : "生词复习"}</strong>
          <span>
            {done ? index : index + 1} / {queue.length}
          </span>
        </div>
        <progress aria-label="本轮已复习" value={index} max={queue.length} />
        <span>
          已掌握 {learned}　稍后再练 {later.length}
        </span>
      </header>
      {done ? (
        <section className="panel roundResult">
          <CircleCheck />
          <h2>本轮复习完成</h2>
          <RoundFeedback>
            {later.length
              ? "下一轮先听「" +
                later[0].term.surface +
                "」的原句，再试着回忆意思。"
              : next
                ? "这轮生词都已掌握，接着把它们唱进歌词里吧。"
                : "这轮生词都已掌握。下次听到它们，试着直接说出意思吧。"}
          </RoundFeedback>
          <p>
            共复习 {index} 处 · 已掌握 {learned} 处 · 稍后再练 {later.length} 处
          </p>
          {later.length > 0 && (
            <p>现在可以再练一次，仍未掌握的词明天会再次安排。</p>
          )}
          {later.length > 0 && (
            <ul>
              {later.map(({ s, v, l, term }, i) => (
                <li key={i}>
                  <strong lang="ja">{term.surface}</strong>
                  <span>{termMeaning(term) || term.reading}</span>
                  <small>
                    {s.name} · {v.label} · {clock(l.a)}
                  </small>
                </li>
              ))}
            </ul>
          )}
          <div className="roundActions">
            {later.length > 0 && (
              <button className="primary" onClick={again}>
                <RotateCcw />
                再练未掌握的词
              </button>
            )}
            <button
              className={later.length && !next ? "" : "primary"}
              onClick={next ?? exit}
            >
              {next ? "继续练习歌词" : daily ? "完成本轮" : "完成复习"}
              <Check />
            </button>
          </div>
        </section>
      ) : source ? (
        <RoundStage
          key={source.v.key}
          {...{ source, index, saving, failed, answer }}
        />
      ) : (
        <p role="alert">这条收藏已变化，请返回生词本重新开始。</p>
      )}
    </section>
  );
}

function RoundStage({
  source,
  index,
  saving,
  failed,
  answer,
}: {
  source: Source;
  index: number;
  saving: boolean;
  failed: boolean;
  answer: (known: boolean) => Promise<void>;
}) {
  const { s, v, l } = source;
  const lead = v.lyricLeadMs ?? 0;
  const start = Math.max(0, l.a - lead);
  const controller = useRef<Control | null>(null);
  const [preview, setPreview] = useState<Preview>(null);
  const [loop, setLoop] = useState(false);
  const [duration, setDuration] = useState(0);
  const [active, setActive] = useState<typeof l | undefined>(l);
  const [kana, setKana] = useState(true);
  const [zh, setZh] = useState(false);
  const timing = bounds(v.lines, l, lead, duration);
  const last = useRef(index);
  useLayoutEffect(() => {
    if (last.current === index) return;
    last.current = index;
    setActive(l);
    controller.current?.jump(start, false);
  }, [index, l, start]);
  function stop() {
    setLoop(false);
    controller.current?.pause();
  }
  return (
    <div className="roundLayout">
      <div className="roundMedia panel">
        <div className="roundSource">
          <Headphones />
          <strong>{s.name}</strong>
          <span>
            {v.label} · {clock(l.a)}
          </span>
        </div>
        <Player
          controller={controller}
          start={start}
          title={s.name}
          line={active}
          v={v}
          offset={lead}
          settings={null}
          kana={kana}
          zh={zh}
          toggleKana={() => setKana((x) => !x)}
          toggleZh={() => setZh((x) => !x)}
          tick={(ms) => {
            setActive(
              v.lines.findLast(
                (row) => row.a <= ms + lead && (!row.b || row.b > ms + lead),
              ),
            );
            setDuration(controller.current?.duration() ?? 0);
          }}
          save={() => {
            /* A vocabulary drill should not overwrite practice progress. */
          }}
          onSampleEnd={() => setPreview(null)}
          loop={loop ? timing : undefined}
          cancelLoop={() => setLoop(false)}
          repeat={() => {
            if (loop) setLoop(false);
            else if (timing && controller.current?.startAt(timing.a))
              setLoop(true);
          }}
        />
      </div>
      <Question
        key={index}
        {...{ source, duration, preview, saving, failed }}
        stop={() => controller.current?.stopSample()}
        listen={(a, b, kind) => {
          setLoop(false);
          return startPreview(controller, a, b, kind, setPreview);
        }}
        answer={(known) => {
          stop();
          void answer(known);
        }}
      />
    </div>
  );
}

function Question({
  source,
  duration,
  preview,
  saving,
  failed,
  listen,
  stop,
  answer,
}: {
  source: Source;
  duration: number;
  preview: Preview;
  saving: boolean;
  failed: boolean;
  listen: (a: number, b: number, kind: ListenKind) => boolean;
  stop: () => void;
  answer: (known: boolean) => void;
}) {
  const { l, v, term } = source;
  const [open, reveal] = useState(false);
  const [warning, warn] = useState("");
  const { whole, parts, failed: unavailable } = useStudyTokens(l);
  const match = (t: Token) =>
    t[0] === term.surface && describe(t).base === term.base;
  const tokens = whole?.some(match) ? whole : parts;
  const token = tokens?.find(match);
  const lead = v.lyricLeadMs ?? 0;
  const clip = useWordClip(l, tokens, token, duration, lead);
  const timing = bounds(v.lines, l, lead, duration);
  const offset = l.jp.indexOf(term.surface);
  const translation = l.zh || l.analysis?.zh;
  function play(kind: ListenKind = "word") {
    if (
      (kind === "repeat" && preview && typeof preview === "object") ||
      (kind === "line" && preview === "line")
    ) {
      stop();
      return;
    }
    const range =
      kind === "line" ? timing : clip && { a: clip.start, b: clip.end };
    if (!range) return;
    warn(
      listen(range.a, range.b, kind)
        ? ""
        : "请先加载视频，B 站需连接播放器扩展。",
    );
  }
  return (
    <article className="panel roundCard">
      <div className="roundPrompt">
        <span className="tag">{term.pos}</span>
        <h2 lang="ja">{term.surface}</h2>
        <p lang="ja" className="roundLyric">
          {offset < 0 ? (
            l.jp
          ) : (
            <>
              {l.jp.slice(0, offset)}
              <mark>{term.surface}</mark>
              {l.jp.slice(offset + term.surface.length)}
            </>
          )}
        </p>
      </div>
      <div className="roundAudio">
        <PreviewButtons
          preview={preview}
          valid={!!clip && clip.end > clip.start}
          canPlayLine={!!timing}
          play={play}
        />
      </div>
      {warning ? (
        <small role="alert">{warning}</small>
      ) : !token ? (
        <small role="status">
          {unavailable || !l.jp
            ? "无法分词，可听原句。"
            : whole
              ? "分词已变化，可听原句。"
              : "正在分词…"}
        </small>
      ) : null}
      {open ? (
        <div className="roundAnswer" aria-live="polite">
          <div lang="ja">
            {term.surface !== term.base && <strong>{term.base}　</strong>}
            {term.reading}
          </div>
          <strong>{termMeaning(term) || "尚未填写释义"}</strong>
          {translation && <p>{translation}</p>}
        </div>
      ) : (
        <button className="revealTerm" onClick={() => reveal(true)}>
          <BookOpen />
          查看释义
        </button>
      )}
      {failed && (
        <small role="alert">
          复习结果未保存，请先处理上方的保存提示，再次确认。
        </small>
      )}
      <div className="roundActions">
        <button disabled={saving} onClick={() => answer(false)}>
          <RotateCcw />
          稍后再练
        </button>
        <button
          className="primary"
          disabled={saving}
          onClick={() => answer(true)}
        >
          {saving ? "正在保存" : "已掌握"}
          <ChevronRight />
        </button>
      </div>
    </article>
  );
}
