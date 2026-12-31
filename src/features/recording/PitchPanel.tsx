import { CoachAdvice } from "../companion/CoachAdvice";
import { voiceBrief } from "../../domain/coach";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  ChevronDown,
  Play,
  Pause,
  Repeat2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { clock } from "../../domain/model";
import {
  cents,
  comparePitch,
  hop,
  pitchStats,
  vocalProfile,
  type PitchIssue,
} from "../../domain/pitch";
import type { Take } from "../../domain/recording";
import { RoundFeedback } from "../companion/Feedback";
import { usePitch } from "./usePitch";
import { PitchGraph } from "./PitchGraph";
import { PitchRetry } from "./PitchRetry";
import "./pitch.css";

type Props = {
  loading: boolean;
  live: boolean;
  lyricAt: (at: number) => string;
  saveRetry: (take: Take) => Promise<void>;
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
  live,
  lyricAt,
  saveRetry,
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
  const [retry, setRetry] = useState<PitchIssue>();
  const [choice, choose] = useState("");
  const [zoomAt, setZoomAt] = useState<number>();
  const zoom = zoomAt !== undefined;
  const section = useRef<HTMLDivElement>(null);
  const { a, b } = take.range;
  const length = b - a;
  const older = takes.filter(
    (t) => t.id !== take.id && t.range.a === a && t.range.b === b,
  );
  const history = older.find((t) => t.id === choice);
  const source = choice === "local" ? local : history?.audio;
  const mine = usePitch(voice, 0, length, decode);
  const offset = choice === "local" ? a : 0;
  const other = usePitch(source, offset, length, decode, history?.shiftMs);
  const track = mine?.track,
    reference = other?.track;
  const stats = useMemo(() => track && pitchStats(track), [track]);
  const profile = useMemo(() => track && vocalProfile(track), [track]);
  const comparison = useMemo(
    () => (track && reference ? comparePitch(track, reference) : undefined),
    [track, reference],
  );
  const brief = stats && voiceBrief(stats,profile,comparison,!!history);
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
            <small className="pitchTrust">
              高可信音高占可辨时长的{" "}
              {Math.round((100 * stats.reliable) / stats.voiced)}% ·{" "}
              {stats.reliable < stats.voiced * 0.8
                ? "弱声或噪声较多，建议戴耳机复测。"
                : "仅反映周期清晰度，混音仍可能误判。"}
            </small>
            {profile && <section className="vocalProfile" aria-label="本段常用音域">
              <strong>常用音域 · {profile.low.label}–{profile.high.label} · {profile.span} 半音</strong>
              <div>
                {([profile.low, profile.middle, profile.high]).map((point, index) =>
                  <button key={index} onClick={() => replay(Math.max(0,point.at-600),Math.min(length,point.at+900))}>
                    <Play />{["低端","中位","高端"][index]} {point.label}
                  </button>
                )}
              </div>
              <small>取本段高可信帧的第 5、50、95 百分位。点击回听对应位置，范围仅描述这次录音。</small>
            </section>}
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
            {comparison?.distribution && <section className="pitchBalance" aria-label="偏差分布">
              <strong>平均绝对偏差 {comparison.distribution.meanAbsolute} 音分</strong>
              <div aria-hidden="true">
                {(["low","near","high","far"] as const).map(key => <i key={key}
                  data-band={key} style={{width: 100 * comparison.distribution![key] / comparison.overlap + "%"}} />)}
              </div>
              <small>偏低 {seconds(comparison.distribution.low)} · 接近 {seconds(comparison.distribution.near)} · 偏高 {seconds(comparison.distribution.high)}
                {comparison.distribution.far > 0 && " · 大幅偏差 " + seconds(comparison.distribution.far)}</small>
              <small>仅统计双方高可信的重叠时段。相差不足 50 音分算接近，超过 600 音分单列。{history && "历史录音仅供比较。"}</small>
            </section>}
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
                  <strong>建议回听与复练</strong>
                  {comparison.issues.map((item) => (
                    <div className="pitchIssueRow" key={item.start}>
                      <button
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
                      <button
                        aria-label={
                          "复练 " + clock(item.start, true) + " " + label(item)
                        }
                        onClick={() => {
                          pause();
                          setRetry(item);
                        }}
                      >
                        <Repeat2 />
                        复练
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p>可比部分没有发现持续 0.24 秒以上的明显偏差。</p>
              ))}
            {brief && !retry && (!source || !!other) && <details className="practiceCoach">
              <summary>录音复练教练</summary>
              <p>{brief.tip}</p>
              {first && other?.buffer && reference && <button onClick={()=>{pause();setRetry(first);}}>
                复练最长偏差段
              </button>}
              <CoachAdvice summary={brief.summary} question={brief.question}/>
            </details>}
            {retry && other?.buffer && reference && (
              <PitchRetry
                issue={retry}
                original={voice}
                track={track}
                refAudio={other.buffer}
                reference={reference}
                offset={offset}
                take={take}
                save={saveRetry}
                lyricAt={lyricAt}
                live={live}
                decode={decode}
                close={() => setRetry(undefined)}
              />
            )}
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
