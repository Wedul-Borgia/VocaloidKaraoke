import {otherExamples,termKey,vocabularyStats} from "../domain/japanese";
import { lazy, Suspense, useState } from "react";
import { LoadingSkeleton } from "../components/ui/skeleton";
import { useConfirm } from "@/components/ui/confirm";
import {
  BookMarked,
  Check,
  BookOpen,
  ArrowUpRight,
  Trash2,
  Play,
} from "lucide-react";
import { EmptyState } from "../components/Controls";
import type { Song, LineRef, SavedTerm } from "../domain/types";
import { reviewTerm, type DailyPlan } from "../domain/daily";
import { termMeaning } from "../domain/reading/study";
import { clock } from "../domain/model";
import { PageHeading } from "../client/AppLayout";
import type { Enter } from "./SongList";
import {
  ReviewWorkspace,
  Excerpt,
  matchesReview,
  type ReviewView,
} from "./ReviewWorkspace";

const VocabularyRound = lazy(() => import("./VocabularyRound"));
export type Source = LineRef & { term: SavedTerm };
type Group = { key: string; rows: Source[] };
const tabs = ["全部单词", "未掌握", "已掌握", "整句收藏"];

export function VocabularyScreen({
  daily,
  home,
  continueDaily,
  view,
  lines,
  enter,
  openTerm,
  change,
}: {
  daily?: DailyPlan;
  home: () => void;
  continueDaily: () => void;
  view: ReviewView;
  lines: LineRef[];
  enter: Enter;
  openTerm: (source: Source) => void;
  change: (song: Song) => Promise<boolean>;
}) {
  const ask = useConfirm();
  const [round, setRound] = useState<Source[]>();
  const queue = daily?.words ?? round;
  if (queue)
    return (
      <Suspense fallback={<LoadingSkeleton label="正在准备复习…" />}>
        <VocabularyRound
          initial={queue}
          daily={!!daily}
          next={daily?.sentences.length ? continueDaily : undefined}
          lines={lines}
          saveAnswer={(source, known) => update(source, false, known, true)}
          exit={daily ? home : () => setRound(undefined)}
        />
      </Suspense>
    );
  const stats = vocabularyStats(lines);
  const matches = matchesReview(view);
  const songs = new Map<string, Song>(),
    groups = new Map<string, Group>();
  const sentences = [];
  let total = 0,
    learned = 0;
  const sentence = view.tab === "整句收藏";
  for (const row of lines) {
    const { s, v, l } = row;
    if (l.word) songs.set(s.id, s);
    if (
      sentence &&
      l.word &&
      matches(s, v.label, l.jp, l.zh, l.kana, l.note, l.grammar)
    )
      sentences.push({ ...row, key: JSON.stringify([v.key, l.id]) });
    for (const term of l.terms ?? []) {
      if (term.bookmarked === false) continue;
      songs.set(s.id, s);
      if (
        sentence ||
        (view.tab === "未掌握" && term.learned) ||
        (view.tab === "已掌握" && !term.learned)
      )
        continue;
      if (
        !matches(
          s,
          v.label,
          l.jp,
          l.zh,
          l.kana,
          term.base,
          term.surface,
          term.reading,
          term.pos,
          termMeaning(term),
        )
      )
        continue;
      const key = termKey(term);
      if (!groups.has(key)) groups.set(key, { key, rows: [] });
      groups.get(key)!.rows.push({ ...row, term });
      total++;
      if (term.learned) learned++;
    }
  }
  function update(
    { v, l, s, term }: Source,
    remove = false,
    learned = !term.learned,
    reviewed = false,
  ) {
    const terms = (l.terms ?? []).flatMap((t) =>
      t !== term
        ? [t]
        : remove
          ? t.bookmarked === true
            ? [{ ...t, bookmarked: false, learned: false, review: undefined }]
            : []
          : [
              reviewed || learned
                ? reviewTerm(t, learned, Date.now())
                : { ...t, learned, review: undefined },
            ],
    );
    return change({
      ...s,
      versions: s.versions.map((x) =>
        x === v
          ? { ...v, lines: v.lines.map((y) => (y === l ? { ...l, terms } : y)) }
          : x,
      ),
    });
  }
  const shared = { view, tabs, songs: [...songs.values()] };
  return (
    <>
      <PageHeading page={3}>
        {total > learned && (
          <button
            className="primary startReview"
            aria-label="开始复习"
            title="复习当前筛选内未掌握的出处"
            onClick={() => {
              setRound(
                [...groups.values()].flatMap((g) =>
                  g.rows.filter((r) => !r.term.learned),
                ),
              );
              window.scrollTo(0, 0);
            }}
          >
            <Play />
            开始复习<span>{total - learned} 处</span>
          </button>
        )}
      </PageHeading>
      {stats.total>0 && !sentence && <div className="wordStats" aria-label="个人词汇统计">
        <span>全库收藏 <b>{stats.total}</b> 词</span>
        <span>全部出处已掌握 <b>{stats.known}</b> 词</span>
        <span>跨歌曲收藏 <b>{stats.shared}</b> 词</span>
        <progress aria-label="收藏词掌握进度" value={stats.known} max={stats.total}/>
      </div>}
      {sentence ? (
        <ReviewWorkspace
          {...shared}
          rows={sentences}
          count={sentences.length + " 句收藏"}
          empty={
            <EmptyState icon={BookMarked} title="暂无整句收藏">
              旧版手帐中收藏的整句会保留在这里。
            </EmptyState>
          }
          summary={({ l, s, v }) => (
            <>
              <strong>{l.jp || l.zh || l.note}</strong>
              <small>
                {s.name} · {v.label} · {clock(l.a)}
              </small>
            </>
          )}
          detail={({ l, v, s }) => (
            <>
              <div className="reviewMeta">
                {s.name} · {v.label} · {clock(l.a)}
              </div>
              <Excerpt line={l} />
              {l.kana && <p>{l.kana}</p>}
              {l.grammar && <p className="reviewText">{l.grammar}</p>}
              {l.note && (l.jp || l.zh) && (
                <p className="reviewText">{l.note}</p>
              )}
              <div className="reviewActions">
                <button className="primary" onClick={() => enter(v, l)}>
                  <Play />
                  练习本句
                </button>
                {l.jp && (
                  <button onClick={() => enter(v, l, true)}>
                    <BookOpen />
                    精读本句
                  </button>
                )}
              </div>
            </>
          )}
        />
      ) : (
        <ReviewWorkspace
          {...shared}
          rows={[...groups.values()]}
          count={
            groups.size +
            " 个单词 · " +
            total +
            " 个出处" +
            (total && view.tab === "全部单词"
              ? " · 已掌握 " + learned + " / " + total + " 处"
              : "")
          }
          empty={
            <EmptyState
              icon={BookMarked}
              title={
                view.tab === "全部单词"
                  ? "还没有收藏单词"
                  : view.tab === "已掌握"
                    ? "暂时没有已掌握的出处"
                    : "没有未掌握的出处"
              }
            >
              {view.tab === "全部单词"
                ? "在学习模式中点开词卡，选择「收藏单词」。"
                : "可切换到「全部单词」查看所有收藏。"}
            </EmptyState>
          }
          summary={({ rows }) => {
            const { term } = rows[0],
              done = rows.filter((r) => r.term.learned).length;
            return (
              <>
                <span className="reviewRow">
                  <strong lang="ja">{term.base}</strong>
                  <span
                    className="reviewTag"
                    data-grade={done === rows.length ? "已掌握" : ""}
                  >
                    {done === rows.length
                      ? "已掌握"
                      : rows.length === 1
                        ? "未掌握"
                        : done + " / " + rows.length + " 已掌握"}
                  </span>
                </span>
                <small>
                  {[term.reading, term.pos, rows.length + " 个出处"]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
                <span className="reviewPreview">
                  {termMeaning(term) || "尚未填写释义"}
                </span>
              </>
            );
          }}
          detail={({ rows, key }) => (
            <>
              <div className="reviewWord">
                <h3 lang="ja">{rows[0].term.base}</h3>
                <small>{rows[0].term.pos}</small>
              </div>
              <Examples key={key} rows={rows} lines={lines} enter={enter}/>
              {rows.map((source) => {
                const { s, v, l, term } = source;
                const id = JSON.stringify([v.key, l.id, term.surface]);
                return (
                  <article
                    key={id}
                    data-resume={view.source === id || undefined}
                  >
                    <button
                      className="link"
                      onClick={() => {
                        view.filter({ selected: key, source: id });
                        enter(v, l, !!l.jp);
                      }}
                    >
                      {s.name} · {v.label}　{clock(l.a)}
                      <ArrowUpRight />
                    </button>
                    <Excerpt line={l} />
                    <div className="reviewWord">
                      <strong lang="ja">{term.surface}</strong>
                      <small>{term.reading}</small>
                    </div>
                    <p className="reviewText">
                      {termMeaning(term) || "尚未填写释义"}
                    </p>
                    <div className="reviewActions">
                      {l.jp && (
                        <button
                          className="primary"
                          onClick={() => {
                            view.filter({ selected: key, source: id });
                            openTerm(source);
                          }}
                        >
                          <BookOpen />
                          打开词卡
                        </button>
                      )}
                      <button
                        className={term.learned ? "active" : ""}
                        aria-pressed={term.learned}
                        aria-label={term.learned ? "取消掌握" : "标为掌握"}
                        title={term.learned ? "取消掌握" : "标为掌握"}
                        onClick={() => update(source)}
                      >
                        <Check />
                        {term.learned ? "已掌握" : "标为掌握"}
                      </button>
                      <button
                        className="removeTerm"
                        onClick={async () => {
                          if (
                            await ask(
                              "移除单词收藏",
                              "确认移除",
                              "只移除这个出处的收藏。原句、手动释义和其他出处会保留。",
                            )
                          )
                            await update(source, true);
                        }}
                      >
                        <Trash2 />
                        移除
                      </button>
                    </div>
                  </article>
                );
              })}
            </>
          )}
        />
      )}
    </>
  );
}


function Examples({rows,lines,enter}:{rows:Source[];lines:LineRef[];enter:Enter}) {
  const [open,setOpen]=useState(false);
  const [limit,setLimit]=useState(5);
  const examples=open?otherExamples(lines,rows):[];
  return <section className="wordExamples">
    <button className="link" aria-expanded={open} onClick={()=>setOpen(!open)}>
      {open?"收起其他歌曲例句":"查找其他歌曲例句"}
    </button>
    {open && <>
      <small>{examples.length ? "匹配 "+examples.length+" 首歌曲，每首展示一句。按原形或写法匹配，词义可能不同。" : "其他歌曲暂未匹配到相同写法。"}</small>
      {examples.slice(0,limit).map(({s,v,l})=>
        <button className="exampleLine" key={s.id} onClick={()=>enter(v,l,true)}>
          <span lang="ja">{l.jp}</span>
          <small>{s.name} · {v.label} · {clock(l.a)} ↗</small>
        </button>)}
      {examples.length>limit && <button className="link" onClick={()=>setLimit(limit+5)}>更多例句</button>}
    </>}
  </section>;
}
