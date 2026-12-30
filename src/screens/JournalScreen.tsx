import { EmptyState } from "../components/Controls";
import type { Song, LineRef, Line, VersionRef, Entry } from "../domain/types";
import type { Enter } from "./SongList";
import { PageHeading } from "../client/AppLayout";
import type { ReactNode } from "react";
import { lazy, Suspense, useState } from "react";
import type { TrainingRound } from "../domain/training";
import { TrainingSetup } from "../features/practice/Training";
import {
  AudioLines,
  BookOpen,
  NotebookPen,
  Play,
  ListChecks,
} from "lucide-react";
import { clock, journalEntries, isRating } from "../domain/model";
import {
  Excerpt,
  ReviewWorkspace,
  matchesReview,
  type ReviewView,
} from "./ReviewWorkspace";

const RecordingArchive = lazy(
  () => import("../features/recording/RecordingArchive"),
);
const tabs = ["全部记录", "待复习", "我的翻唱"];
type RecordRow = VersionRef & {
  key: string;
  l?: Line;
  e?: Entry;
  date: number;
  title: string;
  preview: string;
};
function date(d: number, full = false) {
  if (!d) return "日期未知";
  const day = new Date(d);
  return day.toLocaleDateString("zh-CN", {
    year:
      full || day.getFullYear() !== new Date().getFullYear()
        ? "numeric"
        : undefined,
    month: "short",
    day: "numeric",
    ...(full ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}
export function JournalScreen({
  songs,
  view,
  actions,
  pending,
  startTraining,
  enter,
}: {
  songs: Song[];
  view: ReviewView;
  actions: ReactNode;
  pending: LineRef[];
  startTraining: (round: TrainingRound) => void;
  enter: Enter;
}) {
  const [archive, setArchive] = useState(false);
  const [setup, setSetup] = useState(false);
  const review = view.tab === "待复习",
    covers = view.tab === "我的翻唱";
  const matches = matchesReview(view);
  const matchTraining = matchesReview({ ...view, song: "" });
  const occurrences = new Map<string, number>();
  const entries: RecordRow[] = review
    ? pending.map(({ s, v, l }) => ({
        key: JSON.stringify([v.key, l.id]),
        s,
        v,
        l,
        date: l.date,
        title: l.grade,
        preview: l.jp || l.zh || l.note,
      }))
    : songs
        .flatMap((s) =>
          journalEntries(s).flatMap((e) => {
            if (covers && !e.ref) return [];
            const v = s.versions.find((v) => v.key === e.key);
            if (!v) return [];
            const l = v.lines.find((l) => l.id === e.line);
            const id = JSON.stringify([v.key, e.line, e.date, e.title]);
            const n = occurrences.get(id) ?? 0;
            occurrences.set(id, n + 1);
            return [
              {
                key: id + "-" + n,
                s,
                v,
                l,
                e,
                date: e.date,
                title: e.title,
                preview: e.ref || e.note || l?.jp || "",
              },
            ];
          }),
        )
        .sort((a, b) => b.date - a.date);
  const rows = entries.filter(
    ({ s, v, l, e, title, preview }) =>
      (!view.grade || l?.grade === view.grade) &&
      matches(
        s,
        v.label,
        title,
        preview,
        e?.note ?? "",
        l?.jp ?? "",
        l?.zh ?? "",
        l?.kana ?? "",
        l?.note ?? "",
      ),
  );
  return (
    <>
      <PageHeading page={2}>
        <div className="libraryActions">
          {!covers && pending.length > 0 && (
            <button className="primary" onClick={() => setSetup(true)}>
              <ListChecks />
              难句专项
            </button>
          )}
          <button onClick={() => setArchive(true)}>
            <AudioLines />
            录音档案
          </button>
          {actions}
        </div>
      </PageHeading>
      {archive && (
        <Suspense fallback={<div role="status">正在打开录音档案…</div>}>
          <RecordingArchive songs={songs} close={() => setArchive(false)} />
        </Suspense>
      )}
      {setup && (
        <TrainingSetup
          rows={pending.filter(({ s, v, l }) =>
            matchTraining(s, v.label, l.grade, l.jp, l.zh, l.kana, l.note),
          )}
          song={view.song}
          grade={view.grade}
          close={() => setSetup(false)}
          start={startTraining}
        />
      )}
      <ReviewWorkspace
        journal
        view={view}
        tabs={tabs}
        songs={songs}
        rows={rows}
        count={
          review
            ? rows.length + " 句待复习"
            : rows.length + (covers ? " 条翻唱" : " 条记录")
        }
        empty={
          <EmptyState
            icon={NotebookPen}
            title={
              review
                ? "没有待复习的片段"
                : covers
                  ? "还没有翻唱记录"
                  : "还没有练习记录"
            }
          >
            {review
              ? "在练歌模式中将歌词标为「还会卡」或「能跟唱」。"
              : covers
                ? "在歌曲管理的「心得 / 翻唱」里记录翻唱链接。"
                : "在练习室给歌词自评或记录练习心得，就能在这里回顾。"}
          </EmptyState>
        }
        summary={({ s, v, l, title, date: d, preview }) => (
          <>
            <span className="reviewRow">
              <strong>{s.name}</strong>
              <span className="reviewTag" data-grade={title}>
                {title}
              </span>
            </span>
            {preview && <span className="reviewPreview">{preview}</span>}
            <small>
              {date(d)} · {v.label}
              {l && " · " + clock(l.a)}
            </small>
          </>
        )}
        detail={({ s, v, l, e, key, title, date: d }) => {
          const rating = e && isRating(e);
          const jump = (reading = false) => {
            view.filter({ selected: key });
            enter(v, l, reading);
          };
          return (
            <>
              <div className="reviewMeta">
                {date(d, true)} · {v.label}
                {l && " · " + clock(l.a)}
              </div>
              <h3>{s.name}</h3>
              <div className="reviewRow">
                <span className="reviewTag" data-grade={title}>
                  {rating ? "当时 · " : ""}
                  {title}
                </span>
                {rating && l && <small>当前 · {l.grade || "未自评"}</small>}
              </div>
              {l && <Excerpt line={l} />}
              {e?.note && (!rating || e.note !== l?.jp) && (
                <p className="reviewText">
                  {rating ? "当时的歌词　" : ""}
                  {e.note}
                </p>
              )}
              {e?.ref && (
                <div className="reviewRef">
                  <small>翻唱链接或文件名</small>
                  <p>{e.ref}</p>
                </div>
              )}
              {e?.line && !l && <p>原句已移除，可回到歌曲继续练习。</p>}
              {review && l?.jp && l.note && (
                <p className="reviewText">{l.note}</p>
              )}
              <div className="reviewActions">
                <button className="primary" onClick={() => jump()}>
                  <Play />
                  {l ? "练习本句" : "回到歌曲"}
                </button>
                {l?.jp && (
                  <button onClick={() => jump(true)}>
                    <BookOpen />
                    精读本句
                  </button>
                )}
              </div>
            </>
          );
        }}
      />
      <p className="hint">记录保存在此浏览器，建议定期导出备份。</p>
    </>
  );
}
