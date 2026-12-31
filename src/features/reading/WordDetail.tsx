import { useRef, useEffect, useLayoutEffect, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  X,
} from "lucide-react";
import { selectable } from "./InteractiveSentence";
import { requestDefinition } from "../../browser/api";
import {
  describe,
  termMeaning,
  verbParts,
  inflection,
  dictionary,
  type SavedTerm,
  type Token,
} from "../../domain/reading/study";

export function WordDetail({
  children,
  controls,
  position,
  tokens,
  show,
  total,
  move,
  token,
  stored,
  save,
  close,
}: {
  children: React.ReactNode;
  controls: React.ReactNode;
  position: number;
  tokens: Token[];
  show: (token: Token) => void;
  total: number;
  move: (direction: number) => void;
  token: Token;
  stored?: SavedTerm;
  save: (t: SavedTerm) => Promise<boolean>;
  close: () => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const term = describe(token);
  const t = stored ?? term;
  const meaning = termMeaning(t).trim();
  const context = token.detail?.context?.trim();
  const collected = !!stored && stored.bookmarked !== false;
  const [saving, setSaving] = useState(false),
    [failed, setFailed] = useState(false);
  async function collect() {
    setSaving(true);
    try {
      setFailed(!(await save({ ...t, bookmarked: true })));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  const [source, choose] = useState("");
  const [result, report] = useState("");
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    const box = ref.current!;
    function alignVideo() {
      const room = box.closest(".learningRoom");
      if (
        !room ||
        !matchMedia("(max-width:940px)").matches ||
        room.querySelector(".ktv")
      )
        return;
      const screen = room.querySelector(".screen");
      const top =
        document.querySelector(".siteHeader")?.getBoundingClientRect().bottom ??
        0;
      const video = screen?.getBoundingClientRect();
      const card = box.getBoundingClientRect();
      if (
        video &&
        ((video.right > card.left && video.bottom > card.top) ||
          (card.bottom > innerHeight + 1 && video.right <= card.left)) &&
        video.top > top
      )
        window.scrollBy({ top: video.top - top, behavior: "instant" });
    }
    alignVideo();
    window.addEventListener("resize", alignVideo);
    const strip = box.querySelector<HTMLElement>(".wordStrip");
    const active = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (strip && active)
      strip.scrollLeft =
        active.offsetLeft + (active.offsetWidth - strip.clientWidth) / 2;
    box.focus({ preventScroll: true });
    return () => window.removeEventListener("resize", alignVideo);
  }, []);
  useEffect(() => {
    const box = ref.current!;
    const narrow = window.matchMedia("(max-width: 940px)");
    function outside(e: PointerEvent) {
      const target = e.target;
      if (
        !narrow.matches ||
        !(target instanceof Element) ||
        box.contains(target)
      )
        return;
      if (
        target.closest(
          ".studySentence, .playerOptions, .transport button:not([aria-label='全屏播放']), .transport select, .transport input",
        )
      )
        return;
      close();
    }
    document.addEventListener("pointerdown", outside, true);
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !e.defaultPrevented &&
        !document.querySelector(
          "dialog:modal, .stage.ktv, .playerOptions:popover-open, [role=alertdialog]",
        )
      ) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }
    document.addEventListener("keydown", escape);
    return () => {
      request.current?.abort();
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, []);
  useEffect(() => {
    if (!source) return;
    const body = ref.current?.querySelector<HTMLElement>(".termBody");
    const links = body?.querySelector(".definitionBox .dictionaryLinks");
    if (body && links) {
      // Keep the dictionary switcher visible without moving the whole practice room.
      body.scrollTop +=
        links.getBoundingClientRect().top -
        body.getBoundingClientRect().top -
        8;
    }
  }, [source, result]);
  async function query(name: string) {
    request.current?.abort();
    report("");
    if (source === name) {
      choose("");
      return;
    }
    choose(name);
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await requestDefinition(t.base, controller.signal, name);
      if (!response.ok) throw Error();
      const { entry } = await response.json();
      if (!controller.signal.aborted)
        report(
          entry?.meaning
            ? (entry.reading ? "「" + entry.reading + "」 " : "") +
                entry.meaning
            : "没有匹配的释义，可打开原词条查看。",
        );
    } catch {
      if (!controller.signal.aborted) report("查询失败，请重试或打开原词条。");
    }
  }
  return (
    <section
      id="word-detail"
      className="wordCard"
      aria-label="词卡"
      ref={ref}
      tabIndex={-1}
    >
      <div className="row termHeading">
        <h2 lang="ja">
          {t.surface}
          {t.reading && t.reading !== t.surface && <b>{t.reading}</b>}
          <span lang="zh" className="tag">
            {t.pos}
          </span>
        </h2>
        <div className="wordStepper">
          <button
            aria-label="上一个词"
            title="上一个词 (↑)"
            aria-keyshortcuts="ArrowUp"
            disabled={!position}
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <span>
            {position + 1} / {total}
          </span>
          <button
            aria-label="下一个词"
            title="下一个词 (↓)"
            aria-keyshortcuts="ArrowDown"
            disabled={position + 1 === total}
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
        </div>
        <button aria-label="关闭词卡" onClick={close}>
          <X />
        </button>
      </div>
      <div className="wordStrip" lang="ja">
        {tokens.map((item, n) =>
          !selectable(item) ? (
            <span key={n}>{item[0]}</span>
          ) : (
            <button
              key={n}
              aria-label={"切换至 " + item[0]}
              aria-pressed={item === token}
              onClick={() => show(item)}
            >
              {item[0]}
            </button>
          ),
        )}
      </div>
      <div className="termBody">
        {t.base !== t.surface && (
          <div className="termSense">
            <span>原形</span>
            <strong lang="ja">{t.base}</strong>
          </div>
        )}
        {context && context !== meaning.trim() && (
          <div className="termSense">
            <span>本句义</span>
            <strong>{context}</strong>
          </div>
        )}
        {term.meaning &&
          term.meaning !== context &&
          term.meaning !== meaning.trim() && (
            <div className="termSense">
              <span>常见义</span>
              <span>{term.meaning}</span>
            </div>
          )}
        {inflection(token) && <p>{inflection(token)}</p>}
        {t.base === "紅" && (
          <p>
            「紅」可读作「くれない」或「べに」。请以原唱为准，可在编辑模式校对读音。
          </p>
        )}
        {verbParts(token)?.map((part) => (
          <small key={part[2]}>
            <strong lang="ja">{part[0]}</strong>（{part[1]}） · 原形 {part[2]}　
            {describe(part).meaning}
          </small>
        ))}
        {meaning && (
          <div className="termSense">
            <span>{meaning === context ? "本句义" : "释义"}</span>
            <strong>{meaning}</strong>
          </div>
        )}
        {children}
        <section className="definitionBox" aria-label="外部词典">
          <div className="dictionaryLinks">
            <span>词典</span>
            {dictionary(t.base).map(([name]) => (
              <button
                key={name}
                aria-expanded={source === name}
                className={source === name ? "active" : ""}
                onClick={() => query(name)}
                title={"仅发送原形「" + t.base + "」到" + name}
              >
                {name}
              </button>
            ))}
          </div>
          {source && (
            <div className="lookupPreview">
              <p role="status">{result || "查询中…"}</p>
              <small>词典结果仅供临时查看</small>
              <a
                className="link"
                target="_blank"
                rel="noreferrer"
                href={dictionary(t.base).find(([name]) => name === source)?.[1]}
              >
                打开{source}词条 <ExternalLink />
              </a>
            </div>
          )}
        </section>
      </div>
      {failed && <small role="alert">收藏失败，请重试</small>}
      <div className="termFooter wordPlayback">
        {controls}
        <button
          className="primary"
          aria-label={collected ? "已收藏" : saving ? "收藏中…" : "收藏单词"}
          title={collected ? "已收藏" : "收藏单词"}
          disabled={saving || collected}
          onClick={collect}
        >
          {collected ? <Check /> : <Bookmark />}
          <span>{collected ? "已收藏" : saving ? "收藏中…" : "收藏单词"}</span>
        </button>
      </div>
    </section>
  );
}
