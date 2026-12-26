import {
  useState,
  useRef,
  useLayoutEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { ChevronDown, ChevronLeft, ChevronRight, SearchX } from "lucide-react";
import {
  SegmentedControl,
  SearchField,
  EmptyState,
} from "../components/Controls";
import type { Song, Line } from "../domain/types";
import { Furigana } from "../features/reading/Furigana";

export function useReview(tab: string) {
  const [state, set] = useState({
    tab,
    query: "",
    song: "",
    grade: "",
    selected: "",
    source: "",
  });
  function filter(patch: Partial<typeof state>) {
    set((old) => ({ ...old, selected: "", source: "", ...patch }));
  }
  return { ...state, filter };
}
export type ReviewView = ReturnType<typeof useReview>;
const wide = "(min-width: 881px)";
function subscribe(fn: () => void) {
  const media = window.matchMedia(wide);
  media.addEventListener("change", fn);
  return () => media.removeEventListener("change", fn);
}
function normalize(value: string) {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
}
export function matchesReview(view: ReviewView) {
  const words = normalize(view.query).split(/\s+/).filter(Boolean);
  return (s: Song, ...fields: string[]) => {
    if (view.song && s.id !== view.song) return false;
    if (!words.length) return true;
    const haystack = normalize(
      [s.name, s.alias, s.singer, s.author, ...fields].join(" "),
    );
    return words.every((w) => haystack.includes(w));
  };
}
export function Excerpt({ line }: { line: Line }) {
  return (
    <div className="reviewExcerpt">
      {line.jp && (
        <div lang="ja">
          <Furigana text={line.jp} manual={line.kana} ruby={line.ruby} />
        </div>
      )}
      {line.zh && <p>{line.zh}</p>}
      {!line.jp && !line.zh && <p>{line.note || "暂无歌词"}</p>}
    </div>
  );
}
export function ReviewWorkspace<T extends { key: string }>({
  view,
  tabs,
  songs,
  rows,
  summary,
  detail,
  count,
  empty,
  journal = false,
}: {
  view: ReviewView;
  tabs: string[];
  songs: Song[];
  rows: T[];
  summary: (row: T) => ReactNode;
  detail: (row: T) => ReactNode;
  count: string;
  empty: ReactNode;
  journal?: boolean;
}) {
  const { tab, query, song, grade, selected, filter } = view;
  const desktop = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(wide).matches,
    () => false,
  );
  const list = useRef<HTMLDivElement>(null);
  const current =
    rows.find((r) => r.key === selected) ?? (desktop ? rows[0] : undefined);
  const index = current ? rows.indexOf(current) : -1;
  const filtered = !!(query || song || grade);
  const pending = tab === "待复习";
  function select(i: number) {
    const row = rows[i];
    if (!row) return;
    filter({ selected: row.key });
  }
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const item = box.querySelector("details[open] summary");
    if (!item) {
      box.scrollTop = 0;
      return;
    }
    const source =
      box.parentElement?.querySelector<HTMLElement>("[data-resume]");
    if (!desktop) {
      (source ?? item).scrollIntoView({ block: source ? "start" : "nearest" });
      return;
    }
    if (source?.parentElement)
      source.parentElement.scrollTop =
        source.getBoundingClientRect().top -
        source.parentElement.getBoundingClientRect().top +
        source.parentElement.scrollTop;
    const rect = item.getBoundingClientRect(),
      bounds = box.getBoundingClientRect();
    if (rect.top < bounds.top) box.scrollTop += rect.top - bounds.top;
    else if (rect.bottom > bounds.bottom)
      box.scrollTop += rect.bottom - bounds.bottom;
  }, [current?.key, desktop, index, view.source]);
  const reset = () => filter({ song: "", grade: "", query: "" });
  const label = journal ? "手帐" : "生词";
  return (
    <section className={"reviewSpace" + (journal ? "" : " wordBook")}>
      <div className="reviewBar">
        <SegmentedControl
          label={label + "分类"}
          className="reviewTabs"
          options={tabs}
          index={tabs.indexOf(tab)}
          onSelect={(i) => filter({ tab: tabs[i], grade: "" })}
        />
        <SearchField
          label={"搜索" + label}
          placeholder={
            journal ? "歌曲、歌词、心得或翻唱" : "原形、读音、释义、歌词或歌曲"
          }
          value={query}
          onChange={(query) => filter({ query })}
        />
        <div className="reviewSelectors">
          <select
            aria-label={label + "歌曲"}
            value={song}
            onChange={(e) => filter({ song: e.target.value })}
          >
            <option value="">全部歌曲</option>
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            {song && !songs.some((s) => s.id === song) && (
              <option value={song}>原歌曲已移除</option>
            )}
          </select>
          {pending && (
            <select
              aria-label="自评筛选"
              value={grade}
              onChange={(e) => filter({ grade: e.target.value })}
            >
              <option value="">全部自评</option>
              <option>还会卡</option>
              <option>能跟唱</option>
            </select>
          )}
        </div>
      </div>
      <div className="reviewStats">
        <span role="status">{count}</span>
        {filtered && rows.length > 0 && (
          <button className="link" onClick={reset}>
            清除筛选
          </button>
        )}
      </div>
      {!rows.length ? (
        <div className="panel">
          {filtered ? (
            <EmptyState
              icon={SearchX}
              title="没有匹配的结果"
              action={<button onClick={reset}>清除筛选</button>}
            >
              换个关键词，或放宽歌曲和状态筛选。
            </EmptyState>
          ) : (
            empty
          )}
        </div>
      ) : (
        <div className="reviewSplit">
          <div ref={list} className="reviewList">
            {rows.map((row, i) => {
              const active = row === current;
              return (
                <details key={row.key} open={active}>
                  <summary
                    onClick={(e) => {
                      e.preventDefault();
                      if (active && !desktop) filter({});
                      else select(i);
                    }}
                    onKeyDown={(e) => {
                      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                      e.preventDefault();
                      const n = i + (e.key === "ArrowDown" ? 1 : -1);
                      select(n);
                      list.current
                        ?.querySelectorAll("summary")
                        [n]?.focus({ preventScroll: true });
                    }}
                  >
                    <span className="reviewItemText">{summary(row)}</span>
                    {desktop ? <ChevronRight /> : <ChevronDown />}
                  </summary>
                  {active && !desktop && (
                    <div className="reviewBody">{detail(row)}</div>
                  )}
                </details>
              );
            })}
          </div>
          {desktop && current && (
            <div className="reviewReader">
              <div className="reviewNav">
                <span>
                  {pending
                    ? "待复习片段"
                    : journal
                      ? "练习记录"
                      : tab === "整句收藏"
                        ? "整句收藏"
                        : "单词出处"}
                </span>
                <small>
                  {index + 1} / {rows.length}
                </small>
                <button
                  aria-label="上一条"
                  disabled={!index}
                  onClick={() => select(index - 1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="下一条"
                  disabled={index === rows.length - 1}
                  onClick={() => select(index + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className="reviewBody" key={current.key}>
                {detail(current)}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
