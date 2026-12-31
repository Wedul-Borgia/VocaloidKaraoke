import type { CSSProperties } from "react";
import { Play, BookOpen, Ellipsis, ChartNoAxesColumn } from "lucide-react";
import { clock, source } from "../domain/model.ts";
import type { Version, Line, LineRef } from "../domain/types.ts";
import { readingLine, type SongChoice, type Summary } from "../domain/catalog";
export type Enter = (version: Version, line?: Line, reading?: boolean) => void;

function RecordArt({ name }: { name: string }) {
  let hue = 0;
  for (const char of name) hue = (hue * 31 + char.charCodeAt(0)) % 360;
  return (
    <span
      className="recordArt"
      aria-hidden="true"
      style={{ "--tone": hue } as CSSProperties}
    />
  );
}

export function VersionProgress({ item }: { item: Summary }) {
  const { total, rated, pending } = item;
  return (
    <span className="versionProgress">
      {total ? (
        <>
          <span className="progressLabel">
            已评 {rated} / {total} 句
          </span>
          <span className="ratingTrack" aria-hidden="true">
            <span style={{ width: (rated / total) * 100 + "%" }} />
          </span>
        </>
      ) : (
        <span className="progressLabel">缺歌词</span>
      )}
      {pending > 0 && <span className="reviewCount">待复习 {pending}</span>}
    </span>
  );
}

export function SongList({
  choices,
  enter,
  inspect,
  manage,
  review = false,
}: {
  choices: SongChoice[];
  inspect: (key: string) => void;
  enter: Enter;
  manage?: (item: SongChoice) => void;
  review?: boolean;
}) {
  return (
    <>
      {choices.map((item) => {
        const { s, selected } = item;
        const { v } = selected;
        const target = review ? selected.review : undefined;
        const label = s.name + " · " + v.label;
        return (
          <article className="songEntry" key={v.key}>
            <button
              className="song"
              onClick={() => enter(v, target)}
              title={target ? "从待复习片段开始" : label}
            >
              <span className={"cover " + (s.id === "demo" ? "art" : "")}>
                {s.cover ? (
                  <img loading="lazy" decoding="async" alt="" src={s.cover} />
                ) : (
                  s.id !== "demo" && <RecordArt name={s.name} />
                )}
              </span>
              <span className="grow">
                <strong>{s.name}</strong>
                <small>
                  {[s.author, s.singer].filter(Boolean).join(" / ") ||
                    source(v.key)}
                </small>
                <span className="songVersion">
                  {v.label}
                  {(target || !!v.visited) && (
                    <time>{clock(target?.a ?? v.pos)}</time>
                  )}
                </span>
              </span>
              <VersionProgress item={selected} />
              <span className="tag songState" data-state={s.state}>
                {s.state}
              </span>
            </button>
            <div className="entryActions">
              <button
                className="link progressEntry"
                aria-label={"学习进度 " + label}
                title="学习进度"
                onClick={() => inspect(v.key)}
              >
                <ChartNoAxesColumn />
                <span>进度</span>
              </button>
              {!!selected.total && (
                <button
                  className="link readSong"
                  aria-label={"精读 " + label}
                  title="进入精读"
                  onClick={() =>
                    enter(v, target?.jp.trim() ? target : readingLine(v), true)
                  }
                >
                  <BookOpen />
                  <span>精读</span>
                </button>
              )}
              {manage && (
                <button
                  className="link manageEntry"
                  aria-label={"管理 " + s.name}
                  title="版本与歌曲管理"
                  onClick={() => manage(item)}
                >
                  {s.versions.length > 1 && (
                    <span>{s.versions.length} 版本</span>
                  )}
                  <Ellipsis />
                </button>
              )}
            </div>
          </article>
        );
      })}
    </>
  );
}

export function ReviewList({
  pending,
  enter,
}: {
  pending: LineRef[];
  enter: Enter;
}) {
  const review = pending.map(({ s, v, l }) => (
    <button key={v.key + l.id} className="song" onClick={() => enter(v, l)}>
      <span className="stamp">{clock(l.a)}</span>
      <span className="grow">
        <strong>{l.jp || l.note || s.name}</strong>
        <small>
          {s.name}
          {s.versions.length > 1 && " · " + v.label}　{l.note || l.grade}
        </small>
      </span>
      <Play />
    </button>
  ));
  return <>{review}</>;
}
