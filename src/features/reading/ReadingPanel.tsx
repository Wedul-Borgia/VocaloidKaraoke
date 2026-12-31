import type { useReadingLayout } from "../settings/reading-layout";
import { useConfirm } from "@/components/ui/confirm";
import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type ComponentProps,
} from "react";
import { WordDetail } from "./WordDetail";
import { Search, Bookmark, ChevronDown, Square, Volume2 } from "lucide-react";
import { useExampleAudio } from "./useExampleAudio";
import {
  clock,
  type Line,
  type Song,
  type Version,
} from "../../domain/model.ts";
import { describe, grammar, type Token } from "../../domain/reading/study.ts";
import { Furigana, readTokens } from "./Furigana";
import {
  examples,
  phrases,
  pronunciation,
} from "../../domain/reading/close-reading";
import "./reading.css";
import { WordRangeEditor } from "./WordRangeEditor";

import {
  PreviewButtons,
  useWordClip,
  type Preview,
  type ListenKind,
} from "./WordPreview";
export type ReadingProps = {
  songs: Song[];
  songId: string;
  enter: (v: Version, l: Line) => void;
  listen: (a: number, b: number, kind?: ListenKind) => boolean;
  duration: number;
};

function Examples({
  songs,
  songId,
  enter,
  word,
  audio,
}: Pick<ReadingProps, "songs" | "songId" | "enter"> & {
  word: Token;
  audio: ReturnType<typeof useExampleAudio>;
}) {
  const [search, start] = useState(false);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState(false);
  const [results, set] = useState<Awaited<ReturnType<typeof examples>>>();
  useEffect(() => {
    if (!search || results) return;
    const controller = new AbortController();
    const signal = controller.signal;
    setFailed(false);
    examples(songs, songId, word, readTokens, signal)
      .then((items) => {
        if (!signal.aborted)
          set(
            items.sort(
              (a, b) =>
                Number(b.version.key.startsWith("local:")) -
                Number(a.version.key.startsWith("local:")),
            ),
          );
      })
      .catch(() => {
        if (!signal.aborted) setFailed(true);
      });
    return () => controller.abort();
    // Snapshot the library on request. Playback updates song positions continuously.
  }, [search]);
  useLayoutEffect(() => {
    const button = toggleButton.current;
    const body = button?.closest<HTMLElement>(".termBody");
    const first =
      button?.parentElement?.querySelector<HTMLElement>(".exampleRow");
    if (!search || !button || !body || !first) return;
    const box = body.getBoundingClientRect();
    const top = button.getBoundingClientRect().top;
    if (top < box.top - 1 || top >= box.bottom) return;
    const overflow = first.getBoundingClientRect().bottom - box.bottom;
    if (overflow > 0)
      body.scrollTop += Math.min(overflow + 10, Math.max(0, top - box.top - 8));
  }, [search, results]);
  return (
    <>
      {" "}
      <button
        ref={toggleButton}
        aria-expanded={search}
        onClick={() => {
          audio.stop();
          start(!search);
        }}
      >
        <Search size={14} />
        {search ? "收起例句" : "曲库例句"}
      </button>{" "}
      {search && (
        <div className="readingMatches">
          <small role="status">
            {failed
              ? "查找失败，请收起后重试。"
              : !results
                ? "正在查找其他歌曲…"
                : results.length
                  ? "其他歌曲中的「" +
                    describe(word).base +
                    "」 · " +
                    results.length +
                    " 句"
                  : "其他歌曲中暂无同原形、同词性的例句。"}
          </small>
          {results?.map(({ song, version, line, match }) => (
            <div key={line.jp} className="exampleRow">
              <button
                className="exampleOpen"
                onClick={() => {
                  audio.stop();
                  enter(version, line);
                }}
              >
                <small>
                  {song.name} · {clock(line.a)} ↗
                </small>
                <span lang="ja">
                  <Furigana
                    text={line.jp}
                    manual={line.kana}
                    ruby={line.ruby}
                  />
                </span>
                <small>
                  <b>{match}</b> {line.zh}
                </small>
              </button>
              {version.key.startsWith("local:") && (
                <button
                  className="examplePlay"
                  data-playing={audio.active === line}
                  onClick={() => audio.toggle(version, line)}
                >
                  {audio.active === line ? (
                    <>
                      <Square />
                      {audio.loading ? "取消加载" : "停止例句"}
                    </>
                  ) : (
                    <>
                      <Volume2 />
                      试听例句
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
          {audio.error && <small role="alert">{audio.error}</small>}
        </div>
      )}{" "}
    </>
  );
}

export function WordCard({
  detail,
  replay,
  preview,
  stopSample,
  timing,
  line,
  tokens,
  token,
  lead,
  change,
  pause,
  ...props
}: ReadingProps & {
  replay: number;
  preview: Preview;
  stopSample: () => void;
  timing?: { a: number; b: number };
  detail: Omit<
    ComponentProps<typeof WordDetail>,
    "token" | "tokens" | "children" | "controls"
  >;
  line: Line;
  tokens: Token[];
  token: Token;
  lead: number;
  change: (l: Line) => void;
  pause: () => void;
}) {
  const [error, warn] = useState("");
  const duration = props.duration;
  const exampleAudio = useExampleAudio(pause);
  const row = useWordClip(line, tokens, token, duration, lead);
  const attempted = useRef<number | null>(null);
  const series = typeof preview === "object" ? preview : null;
  function play(kind: ListenKind = "word") {
    exampleAudio.stop();
    if (
      (kind === "repeat" && series) ||
      (kind === "line" && preview === "line")
    ) {
      stopSample();
      return;
    }
    const range =
      kind === "line" ? timing : row && { a: row.start, b: row.end };
    if (!range || range.b <= range.a) return;
    warn(
      props.listen(range.a, range.b, kind)
        ? ""
        : "请先加载视频，B 站需连接播放器扩展。",
    );
  }
  useEffect(() => {
    if (attempted.current === replay) return;
    attempted.current = replay;
    play();
  }, [replay]);
  const { beats, tips } = pronunciation(row?.reading ?? "");
  const valid = !!row && row.end > row.start;
  return (
    <WordDetail
      {...detail}
      token={token}
      tokens={tokens}
      controls={
        <PreviewButtons
          preview={preview}
          valid={valid}
          canPlayLine={!!timing}
          play={play}
        />
      }
    >
      {row && (
        <section className="readDetail">
          {row.surface !== token[0] && (
            <b lang="ja">
              词组 · {row.surface}　{row.reading}
            </b>
          )}
          {row.reading && /^[ぁ-んー]+$/.test(row.reading) && (
            <div className="readBeats" lang="ja">
              {beats.map((beat, i) => (
                <span key={i}>{beat}</span>
              ))}
              <small lang="zh">{beats.length} 拍</small>
            </div>
          )}
          {tips.map((t) => (
            <small key={t}>{t}</small>
          ))}
          <div className="readActions dictionaryLinks">
            <Examples {...props} word={token} audio={exampleAudio} />
          </div>
          <div className="sampleTiming">
            <small role="status">
              {row.end <= row.start
                ? "片段超出视频范围，请调整歌词校准。"
                : error || (
                    <>
                      {clock(row.start, true)} – {clock(row.end, true)}
                      {!line.cues?.some((c) => c[0] === row.to) && " · 估算"}
                    </>
                  )}
            </small>
            <WordRangeEditor
              key={lead}
              {...{ line, tokens, lead, duration, row }}
              pause={() => {
                exampleAudio.stop();
                pause();
              }}
              listen={props.listen}
              save={(l) => {
                warn("");
                change(l);
              }}
            />
          </div>
        </section>
      )}
    </WordDetail>
  );
}

export function ReadingPanel({
  layout,
  toggle,
  change,
  line,
  tokens,
  show,
  duration,
}: {
  change: (l: Line) => void;
  line: Line;
  tokens: Token[];
  show: (t: Token) => void;
  duration: number;
} & Pick<ReturnType<typeof useReadingLayout>, "layout" | "toggle">) {
  const ask = useConfirm();
  const rows = phrases(line, tokens, duration).map((r, i) => {
    const term = describe(r.token);
    const saved = line.terms?.find(
      (x) => x.base === term.base && x.surface === term.surface,
    );
    return {
      ...r,
      i,
      term,
      saved: saved?.bookmarked === false ? undefined : saved,
      record: saved,
    };
  });
  const visible = rows.filter(
    ({ term, saved, token: rowToken }) =>
      !(
        layout.hideParticles &&
        (term.pos.includes("助词") || rowToken[3] === "助詞")
      ) && !(layout.unlearned && saved?.learned),
  );
  const rules =
    line.analysis?.grammar ?? grammar(tokens.filter((t) => t[0].trim()));
  const a = line.analysis;
  function header(
    key: "sentence" | "words" | "grammar",
    title: string,
    count?: string,
  ) {
    return (
      <button
        className="readingHeading"
        aria-expanded={layout[key]}
        onClick={() => toggle(key)}
      >
        <ChevronDown size={16} />
        {title}
        {count && <small>{count}</small>}
      </button>
    );
  }
  return (
    <div className="closeReading">
      {layout.sentence &&
        (a?.structure ||
          a?.summary ||
          (a?.zh && line.zh && a.zh !== line.zh)) && (
          <div className="sentenceBody">
            {a.structure && <p>{a.structure}</p>}
            {a.summary && <p>{a.summary}</p>}
            {a.zh && line.zh && a.zh !== line.zh && <p>参考译文 · {a.zh}</p>}
          </div>
        )}
      <section className="readingGroup" data-part="words">
        {header(
          "words",
          "单词解析",
          (visible.length === rows.length ? "" : visible.length + " / ") +
            rows.length +
            " 词",
        )}
        {layout.words && (
          <>
            <div className="wordFilters">
              <label>
                <input
                  type="checkbox"
                  checked={layout.hideParticles}
                  onChange={() => toggle("hideParticles")}
                />
                隐藏助词
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={layout.unlearned}
                  onChange={() => toggle("unlearned")}
                />
                仅看未掌握
              </label>
            </div>
            {!visible.length && (
              <p className="hint">
                {rows.length
                  ? "没有符合筛选条件的词。"
                  : "本句没有可分析的词。"}
              </p>
            )}
            {visible.map(({ i, term, saved, record, ...row }) => {
              const context = row.token.detail?.context;
              const meaning =
                record?.bookmarked !== undefined
                  ? record.meaning
                  : saved?.meaning || context || term.meaning;
              return (
                <div key={i} className="readingWord">
                  <div className="wordLine">
                    <button
                      className="wordRow"
                      aria-label={"精读 " + row.surface}
                      aria-controls="word-detail"
                      onClick={() => show(row.token)}
                    >
                      <span lang="ja">
                        <strong>{row.surface}</strong>
                        <small>{row.reading}</small>
                      </span>
                      <span>
                        {meaning || "待查词"}
                        <small>
                          {term.pos}
                          {saved && (saved.learned ? " · 已掌握" : " · 已收藏")}
                        </small>
                      </span>
                    </button>
                    <button
                      className="markTerm"
                      aria-label={(saved ? "取消收藏 " : "收藏 ") + row.surface}
                      aria-pressed={!!saved}
                      title={saved ? "取消本句收藏" : "收藏至生词本"}
                      onClick={async () => {
                        if (
                          saved &&
                          !(await ask(
                            "取消单词收藏",
                            "确认移除",
                            "从生词本移除本句的「" + row.surface + "」？",
                          ))
                        )
                          return;
                        change({
                          ...line,
                          terms:
                            record?.bookmarked !== undefined
                              ? line.terms?.map((t) =>
                                  t === record
                                    ? {
                                        ...t,
                                        bookmarked: !saved,
                                        learned: false,
                                        review: undefined,
                                      }
                                    : t,
                                )
                              : saved
                                ? line.terms?.filter((t) => t !== saved)
                                : [...(line.terms ?? []), term],
                        });
                      }}
                    >
                      <Bookmark
                        size={17}
                        fill={saved ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                </div>
              );
            })}
          </>
        )}
      </section>
      <section className="readingGroup" data-part="grammar">
        {header(
          "grammar",
          "语法解析",
          rules.length + (line.grammar ? 1 : 0) + " 项",
        )}
        {layout.grammar && (
          <div className="grammarBody">
            {line.grammar && <p>{line.grammar}</p>}
            {rules.map(([name, text], index) => (
              <p key={index}>
                <b>{name}</b>　{text}
              </p>
            ))}
            <small>
              {line.analysis?.reviewed
                ? "已保留手动编辑的内容。"
                : line.analysis
                  ? "AI 解析 · 请结合上下文核对。"
                  : rules.length
                    ? "按词形匹配的常见用法，需结合上下文理解。"
                    : "未匹配到常见句型，可通过整曲 AI 解析补充。"}
            </small>
          </div>
        )}
      </section>
    </div>
  );
}
