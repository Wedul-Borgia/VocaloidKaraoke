import { DailyPractice, useDailyPlan, type DailyProps } from "./DailyPractice";
import { Companion } from "../features/companion/Companion";
import { Button } from "@/components/ui/button";
import type { LineRef, VersionRef } from "../domain/types.ts";
import {
  AudioLines,
  Play,
  ArrowRight,
  Bookmark,
  BookOpen,
  History,
  Plus,
  Headphones,
} from "lucide-react";
import { source, clock } from "../domain/model.ts";
import { practiceSummary, readingLine } from "../domain/catalog";
import { SongList, ReviewList, type Enter } from "./SongList";

export function HomeScreen({
  recent,
  pending,
  versions,
  go,
  enter,
  onAdd,
  inspect,
  ...daily
}: DailyProps & {
  inspect: (key: string) => void;
  recent: VersionRef;
  pending: LineRef[];
  versions: VersionRef[];
  go: (page: number) => void;
  enter: Enter;
  onAdd: () => void;
}) {
  const { s, v } = recent;
  const today = useDailyPlan(daily);
  const review = pending[0]?.l;
  const cue = review ?? readingLine(v);
  const resume = !!(v.visited || review);
  const played = versions.filter((item) => item.v.visited);
  const choices = (played.length ? played : versions)
    .slice(0, 4)
    .map(({ s, v }) => ({ s, selected: practiceSummary(v) }));
  const hard = pending.filter(({ l }) => l.grade === "还会卡").length;
  return (
    <>
      <section
        className={"hero" + (!s.cover ? " art" : "")}
        aria-label="本次练习"
      >
        {s.cover && <img className="heroCover" src={s.cover} alt="" />}
        <div className="heroInfo">
          <div className="eyebrow">
            <AudioLines />
            {review
              ? "待复习片段"
              : v.visited
                ? "上次练到"
                : v.key === "demo"
                  ? "示例练习"
                  : "开始跟唱"}
            {resume && <time>{clock(review?.a ?? v.pos)}</time>}
          </div>
          <h1 lang="ja" title={s.name}>
            {s.name}
          </h1>
          <div className="meta">
            <span>
              {[s.author, s.singer].filter(Boolean).join(" / ") ||
                source(v.key)}
            </span>
            <span>{v.label}</span>
          </div>
          {cue && (
            <div className="heroExcerpt">
              <strong lang="ja" title={cue.jp || cue.note}>
                {cue.jp || cue.note || cue.grade}
              </strong>
              {cue.zh && <span title={cue.zh}>{cue.zh}</span>}
            </div>
          )}
          <div className="heroActions">
            <Button
              variant="primary"
              size="lg"
              onClick={() => enter(v, review)}
            >
              <Play fill="currentColor" />
              {resume ? "继续练习" : "开始练习"}
            </Button>
            {cue?.jp.trim() && (
              <Button size="lg" onClick={() => enter(v, cue, true)}>
                <BookOpen />
                精读本句
              </Button>
            )}
          </div>
        </div>
        <Companion
          key={v.key}
          home={{
            lines: v.lines,
            cue,
            read: (l) => enter(v, l, true),
            progress: () => inspect(v.key),
          }}
          plan={today.plan}
          resume={resume}
          onDaily={() => daily.startDaily(today.plan)}
        />
        <div className="heroSource">
          <Headphones />
          {source(v.key)}
        </div>
      </section>
      <DailyPractice {...daily} {...today} />
      <div className="columns homeColumns">
        <section>
          <div className="row">
            <h2>
              <History />
              {played.length ? "最近练习" : "我的曲库"}
            </h2>
            <div className="homeLinks">
              <button className="link" onClick={onAdd}>
                <Plus />
                添加歌曲
              </button>
              <button className="link" onClick={() => go(1)}>
                查看全部
                <ArrowRight />
              </button>
            </div>
          </div>
          <div className="panel recentList">
            <SongList choices={choices} enter={enter} inspect={inspect} />
          </div>
        </section>
        <section>
          <div className="row">
            <h2>
              <Bookmark />
              待复习 <small>{pending.length} 句</small>
            </h2>
            <button className="link" onClick={() => go(2)}>
              练习手帐 <ArrowRight />
            </button>
          </div>
          <div className="panel homeReviews">
            {pending.length ? (
              <>
                <div className="reviewSummary">
                  <span>还会卡 {hard}</span>
                  <span>能跟唱 {pending.length - hard}</span>
                </div>
                <ReviewList pending={pending.slice(0, 4)} enter={enter} />
              </>
            ) : (
              <div className="noReview">
                <Bookmark />
                <div>
                  <strong>还没有待复习的片段</strong>
                  <p>
                    练歌时把一句标为「还会卡」或「能跟唱」，就能从这里回到原句。
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
