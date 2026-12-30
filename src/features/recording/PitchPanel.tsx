import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  ChevronDown,
  Play,
  Pause,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { clock } from "../../domain/model";
import {
  centre,
  cents,
  comparePitch,
  hop,
  pitchStats,
  type PitchTrack,
  type PitchIssue,
} from "../../domain/pitch";
import type { Take } from "../../domain/recording";
import { RoundFeedback } from "../companion/Feedback";
import { analyzePitch } from "./analyzePitch";
import "./pitch.css";

type Props = {
  loading: boolean;
  voice: AudioBuffer;
  local?: AudioBuffer;
  take: Take;
  takes: Take[];
  position: number;
  playing: boolean;
  seek: (ms: number) => void;
  replay: (from: number, to: number) => void;
  pause: () => void;
  decode: (file: Blob) => Promise<AudioBuffer>;
};
function usePitch(
  source: AudioBuffer | Blob | undefined,
  offset: number,
  length: number,
  decode: Props["decode"],
) {
  const [result, set] = useState<{
    source: AudioBuffer | Blob;
    track?: PitchTrack;
    error?: string;
  }>();
  useEffect(() => {
    if (!source) {
      set(undefined);
      return;
    }
    const session = new AbortController();
    async function run(input: AudioBuffer | Blob) {
      try {
        const buffer = input instanceof Blob ? await decode(input) : input;
        if (session.signal.aborted) return;
        if (buffer.duration * 1000 <= offset) {
          set({ source: input, error: "参考音频未覆盖此时间段。" });
          return;
        }
        const track = await analyzePitch(
          buffer,
          offset,
          length,
          session.signal,
        );
        if (!session.signal.aborted) set({ source: input, track });
      } catch {
        if (!session.signal.aborted)
          set({
            source: input,
            error: "本机分析失败，请重新打开分析或检查音频。",
          });
      }
    }
    void run(source);
    return () => session.abort();
  }, [source, offset, length, decode]);
  return source && result?.source === source ? result : undefined;
}
const seconds = (ms: number) => (ms / 1000).toFixed(2) + " 秒";
const signed = (n: number) => (Math.round(n) > 0 ? "+" : "") + Math.round(n);
function label(issue: PitchIssue) {
  return (issue.mean > 0 ? "偏高 " : "偏低 ") + Math.abs(issue.mean) + " 音分";
}

export function PitchPanel(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <section className="pitchPanel" data-open={open} inert={props.loading}>
      <button
        className="pitchToggle"
        aria-expanded={open}
        aria-label="音高分析"
        onClick={() => {
          if (open && props.playing) props.pause();
          toggle(!open);
        }}
      >
        <AudioLines />
        音高分析<small>{open ? "收起" : "本机检测 · 可选人声对照"}</small>
        <ChevronDown />
      </button>
      {open && <Analysis {...props} />}
    </section>
  );
}
function Analysis({
  voice,
  local,
  take,
  takes,
  position,
  playing,
  seek,
  replay,
  pause,
  decode,
}: Props) {
  const [choice, choose] = useState("");
  const [zoomAt, setZoomAt] = useState<number>();
  const zoom = zoomAt !== undefined;
  const section = useRef<HTMLDivElement>(null);
  const { a, b } = take.range;
  const length = b - a;
  const older = takes.filter(
    (t) => t.id !== take.id && t.range.a === a && t.range.b === b,
  );
  const source =
    choice === "local" ? local : older.find((t) => t.id === choice)?.audio;
  const mine = usePitch(voice, 0, length, decode);
  const other = usePitch(source, choice === "local" ? a : 0, length, decode);
  const track = mine?.track,
    reference = other?.track;
  const stats = useMemo(() => track && pitchStats(track), [track]);
  const comparison = useMemo(
    () => (track && reference ? comparePitch(track, reference) : undefined),
    [track, reference],
  );
  const refStats = useMemo(
    () => reference && pitchStats(reference),
    [reference],
  );
  useEffect(() => {
    if (!source) choose("");
  }, [source]);
  useEffect(() => {
    if (mine)
      section.current?.parentElement?.scrollIntoView({ block: "start" });
  }, [mine, other]);
  const i = Math.floor(position / hop);
  const f = track?.hz[i],
    ref = reference?.hz[i];
  const difference =
    f && ref && track!.confidence[i] >= 0.92 && reference!.confidence[i] >= 0.92
      ? cents(f, ref)
      : undefined;
  const windowLength = zoom ? Math.min(3000, length) : length;
  const centered = Math.max(0, Math.min(position - 1500, length - 3000));
  const start = zoom
    ? position < zoomAt || position > zoomAt + windowLength
      ? centered
      : zoomAt
    : 0;
  useEffect(() => {
    if (zoom && start !== zoomAt) setZoomAt(start);
  }, [zoom, start, zoomAt]);
  const first = comparison?.issues[0];
  return (
    <div className="pitchBody" ref={section}>
      {!mine ? (
        <p role="status">正在本机分析录音…</p>
      ) : mine.error ? (
        <p role="alert">{mine.error}</p>
      ) : !stats?.voiced || stats.voiced < 120 ? (
        <p role="status">
          没有足够清晰的持续音高。请靠近麦克风，戴上耳机再清唱一句。
        </p>
      ) : (
        track && (
          <>
            <div className="pitchSummary">
              <span>
                可辨音域
                <strong>
                  {Math.round(stats.lo)}–{Math.round(stats.hi)} Hz
                </strong>
              </span>
              <span>
                可辨时长<strong>{seconds(stats.voiced)}</strong>
              </span>
              <span title="连续音高跨度不超过 70 音分">
                最长平稳段<strong>{seconds(stats.longest)}</strong>
              </span>
              <span title="从录音开始到首个可辨音高">
                首次起声<strong>{seconds(stats.first)}</strong>
              </span>
            </div>
            <label className="pitchSelect">
              参考人声
              <select
                aria-label="参考人声"
                value={source ? choice : ""}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">只看我的录音</option>
                {local && <option value="local">本地原唱 · 单人清唱</option>}
                {older.map((t) => (
                  <option key={t.id} value={t.id}>
                    历史 ·{" "}
                    {new Date(t.created).toLocaleString("zh-CN", {
                      hour12: false,
                    })}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {!local
                ? "可在上方选择本地清唱，也可对照同范围历史录音。伴奏、合唱可能造成误判。"
                : "仅适用于同调、时间对齐的单人清唱。伴奏、合唱或录音延迟可能造成误判。"}
            </small>
            {source && !other && <p role="status">正在分析参考人声…</p>}
            {other?.error && <p role="alert">{other.error}</p>}
            <div className="pitchReadout">
              <span>录音 {f ? Math.round(f) + " Hz" : "—"}</span>
              {reference && (
                <span>参考 {ref ? Math.round(ref) + " Hz" : "—"}</span>
              )}
              {difference !== undefined && <b>{signed(difference)} 音分</b>}
              {length > 3000 && (
                <button
                  className="link"
                  onClick={() => setZoomAt(zoom ? undefined : centered)}
                >
                  {zoom ? <ZoomOut /> : <ZoomIn />}
                  {zoom ? "看全段" : "放大 3 秒"}
                </button>
              )}
            </div>
            <PitchGraph
              {...{ track, reference, position, start, seek }}
              length={windowLength}
              issues={comparison?.issues}
            />
            <div className="pitchAxis">
              <span>{clock(start, true)}</span>
              <span>录音位置 {clock(position, true)}</span>
              <span>{clock(start + windowLength, true)}</span>
            </div>
            <div className="pitchActions">
              <button
                disabled={!playing && position >= voice.duration * 1000}
                onClick={() =>
                  playing
                    ? pause()
                    : replay(
                        Math.max(0, position - 600),
                        Math.min(length, position + 1500),
                      )
                }
              >
                {playing ? <Pause /> : <Play />}
                {playing ? "暂停回听" : "回听此处"}
              </button>
              {comparison && refStats && comparison.overlap >= 400 && (
                <small>
                  起声差 {signed(stats.first - refStats.first)} ms · 可比{" "}
                  {seconds(comparison.overlap)}
                </small>
              )}
            </div>
            {comparison &&
              (comparison.warning ? (
                <p role="status">{comparison.warning}</p>
              ) : first ? (
                <div className="pitchIssues">
                  <strong>建议回听</strong>
                  {comparison.issues.map((item) => (
                    <button
                      key={item.start}
                      onClick={() =>
                        replay(
                          Math.max(0, item.start - 300),
                          Math.min(length, item.end + 300),
                        )
                      }
                    >
                      <Play />
                      {clock(item.start, true)} · {label(item)}
                    </button>
                  ))}
                </div>
              ) : (
                <p>可比部分没有发现持续 0.24 秒以上的明显偏差。</p>
              ))}
            {first && choice === "local" && (
              <RoundFeedback>
                {clock(first.start, true) +
                  " 附近" +
                  (first.mean > 0 ? "偏高" : "偏低") +
                  "，先听听这一小段，再对着原唱慢慢试一次。"}
              </RoundFeedback>
            )}
            <small>
              空白表示没有可靠音高。红区偏高，蓝区偏低。100
              音分为一个半音。仅供回听，不计入自评。
            </small>
          </>
        )
      )}
    </div>
  );
}

function PitchGraph({
  track,
  reference,
  position,
  start,
  length,
  seek,
  issues,
}: {
  track: PitchTrack;
  reference?: PitchTrack;
  position: number;
  start: number;
  length: number;
  seek: Props["seek"];
  issues?: PitchIssue[];
}) {
  const graph = useMemo(() => {
    const left = Math.floor(start / hop),
      right = Math.ceil((start + length) / hop);
    let lo = Infinity,
      hi = -Infinity;
    for (const data of [track, reference])
      if (data)
        for (let i = left; i < Math.min(data.hz.length, right); i++) {
          const f = data.hz[i];
          if (f) {
            lo = Math.min(lo, f);
            hi = Math.max(hi, f);
          }
        }
    if (!hi || lo > hi) {
      lo = 110;
      hi = 440;
    }
    const mid = (Math.log2(lo) + Math.log2(hi)) / 2;
    const span = Math.max(0.5, Math.log2(hi / lo) + 0.2);
    function path(data: PitchTrack) {
      let d = "",
        prev = 0;
      const step = Math.max(1, Math.floor((right - left) / 1800));
      for (let i = left; i < Math.min(right, data.hz.length); i += step) {
        const f = data.hz[i];
        if (!f) {
          prev = 0;
          continue;
        }
        const x = (1000 * (centre(i) - start)) / length,
          y = 100 * (0.5 - (Math.log2(f) - mid) / span);
        d +=
          (prev && Math.abs(cents(f, prev)) < 450 ? "L" : "M") +
          x.toFixed(2) +
          " " +
          y.toFixed(2);
        prev = f;
      }
      return d;
    }
    return {
      voice: path(track),
      ref: reference && path(reference),
      labels: [0.1, 0.5, 0.9].map((t) =>
        Math.round(2 ** (mid + (0.5 - t) * span)),
      ),
    };
  }, [track, reference, start, length]);
  return (
    <div className="pitchGraph">
      {graph.labels.map((n, i) => (
        <span key={i} style={{ top: 10 + i * 40 + "%" }}>
          {n}
        </span>
      ))}
      <div>
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {issues?.map((issue) => (
            <rect
              key={issue.start}
              x={(1000 * (issue.start - start)) / length}
              y="0"
              width={(1000 * (issue.end - issue.start)) / length}
              height="100"
              fill={issue.mean > 0 ? "#ff8e9222" : "#76aaff22"}
            />
          ))}
          {graph.ref && <path className="pitchReference" d={graph.ref} />}
          <path d={graph.voice} />
        </svg>
        <i style={{ left: (100 * (position - start)) / length + "%" }} />
        <input
          type="range"
          aria-label="音高曲线定位"
          min={start}
          max={start + length}
          step={hop}
          value={position}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
    </div>
  );
}
