import { useEffect, useMemo, useRef, useState } from "react";
import { ScanLine, X, Play } from "lucide-react";
import { useLocalAudio } from "../editor/Wave.tsx";
import {
  preview,
  suggest,
  type AlignmentRow,
} from "../../domain/alignment/alignment.ts";
import { stamp } from "../../domain/lyrics/timeline.ts";
import type { Features } from "../../domain/alignment/onsets.ts";
import type { Line } from "../../domain/model.ts";
import { captureVideo, type VideoSource } from "./video-audio.ts";
import "./align.css";
import { decodeTrack } from "./direct-audio";

const views = ["全部", "变更与冲突", "需复听", "冲突"] as const;
type ReviewView = (typeof views)[number];

type Props = {
  video: () => VideoSource | undefined;
  rows: AlignmentRow[];
  range: number[];
  index: number;
  duration: number;
  loading: boolean;
  pause: () => void;
  apply: (next: Line[]) => void;
};
export function AlignButton(props: Props) {
  const { buffer, busy } = useLocalAudio();
  const [open, show] = useState(false);
  return (
    <>
      <button
        className="alignButton desktopOnly"
        disabled={props.loading || busy}
        onClick={() => {
          props.pause();
          show(true);
        }}
      >
        <ScanLine />
        智能对齐
      </button>
      {open && (
        <AlignDialog
          key={buffer?.duration ?? 0}
          {...props}
          buffer={buffer}
          close={() => show(false)}
        />
      )}
    </>
  );
}
function AlignDialog({
  video,
  rows,
  range,
  index,
  duration,
  buffer: local,
  close,
  apply,
}: Props & { buffer?: AudioBuffer; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const { read, label, busy } = useLocalAudio();
  const [temporary, keep] = useState<AudioBuffer>();
  const [direct, reading] = useState(false);
  const [speed, setSpeed] = useState(1);
  const buffer = temporary ?? local;
  const recording = useRef<AbortController | null>(null);
  const [capture, setCapture] = useState<{ at: number; duration: number }>();
  const source = video();
  async function record(fast = false) {
    const source = video();
    if (!source || recording.current) return;
    const token = new AbortController();
    recording.current = token;
    say("");
    reading(fast);
    setCapture({ at: -1, duration: source.duration });
    try {
      const streaming = !fast && source.kind !== "demo";
      if (streaming) {
        const streamWorker = startWorker();
        streamWorker?.postMessage({
          start: Math.round(source.duration * 12),
        });
      }
      const data =
        fast && source.direct
          ? await decodeTrack(
              await source.direct(token.signal),
              source.duration,
              token.signal,
            )
          : await captureVideo(
              source,
              token.signal,
              (at) => setCapture({ at, duration: source.duration }),
              speed,
              (chunk) => worker.current?.postMessage({ chunk }, [chunk.buffer]),
            );
      if (!token.signal.aborted) {
        keep(data);
        if (streaming && worker.current) {
          update(90);
          worker.current.postMessage({ finish: true });
        } else analyze(data);
      }
    } catch (e) {
      worker.current?.terminate();
      worker.current = null;
      if (!token.signal.aborted)
        say(e instanceof Error ? e.message : "采集失败，请重试。");
    } finally {
      recording.current = null;
      if (!token.signal.aborted) setCapture(undefined);
    }
  }
  const [scope, setScope] = useState(range[0] === range[1] ? "整首" : "选区");
  const [radius, setRadius] = useState(1500);
  const [rigid, setRigid] = useState(false);
  const [words, setWords] = useState(true);
  const [features, setFeatures] = useState<Features>();
  const [progress, update] = useState<number>();
  const [error, say] = useState("");
  const [enabled, pick] = useState(new Set<number>());
  const [view, setView] = useState<ReviewView>("全部");
  const [listening, listen] = useState("");
  const context = useRef<AudioContext | null>(null);
  const playing = useRef<AudioBufferSourceNode | null>(null);
  const worker = useRef<Worker | null>(null);
  const first = scope === "整首" ? 0 : scope === "本句" ? index : range[0];
  const last =
    scope === "整首" ? rows.length - 1 : scope === "本句" ? index : range[1];
  const group = useMemo(
    () => rows.slice(first, last + 1).map((r) => r.line),
    [rows, first, last],
  );
  const guesses = useMemo(
    () => (features ? suggest(group, features, radius, rigid) : []),
    [features, group, radius, rigid],
  );
  const changes = useMemo(
    () =>
      features
        ? preview(
            rows,
            features,
            guesses,
            first,
            enabled,
            words,
            duration,
            rigid,
          )
        : [],
    [rows, features, guesses, first, enabled, words, duration, rigid],
  );
  const changed = changes.filter((c) => c.changed);
  const blocked = changes.filter((c) => c.blocked);
  function matches(view: ReviewView, i: number) {
    const { changed, blocked } = changes[i];
    switch (view) {
      case "全部":
        return true;
      case "冲突":
        return blocked;
      case "需复听":
        return changed && !blocked && !guesses[i].strong;
      case "变更与冲突":
        return changed || blocked;
    }
  }
  const counts = useMemo(
    () =>
      new Map(
        views.map((name) => [
          name,
          changes.filter((_, i) => matches(name, i)).length,
        ]),
      ),
    [changes, guesses],
  );
  const strong = () =>
    new Set(guesses.flatMap((g, i) => (g.strong ? [i] : [])));
  useEffect(() => {
    pick(strong());
    setView("全部");
  }, [guesses]);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => {
      recording.current?.abort();
      worker.current?.terminate();
      void context.current?.close();
      el.close();
    };
  }, []);
  function startWorker() {
    const fail = () => {
      worker.current?.terminate();
      worker.current = null;
      update(undefined);
      say("本地分析失败，请重新载入音频。");
    };
    try {
      const w = new Worker(new URL("./align.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = w;
      w.onerror = fail;
      w.onmessage = ({ data }) => {
        if (data.features) {
          setFeatures(data.features);
          update(undefined);
          w.terminate();
        } else update(data.progress);
      };
      return w;
    } catch {
      fail();
    }
  }
  function analyze(audio = buffer) {
    if (!audio) return;
    say("");
    update(0);
    const w = startWorker();
    if (!w) return;
    try {
      // Transfer a copy so the original buffer stays available for A/B playback.
      const pcm = audio.getChannelData(0).slice();
      if (audio.numberOfChannels > 1) {
        const other = audio.getChannelData(1);
        for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i] + other[i]) / 2;
      }
      w.postMessage(pcm, [pcm.buffer]);
    } catch {
      w.terminate();
      update(undefined);
      say("音频处理失败，请重试。");
    }
  }
  function stop() {
    playing.current?.stop();
    playing.current = null;
    listen("");
  }
  async function audition(l: Line, key: string) {
    stop();
    if (!buffer || key === listening) return;
    try {
      const ctx = (context.current ??= new AudioContext());
      if (ctx.state === "suspended") await ctx.resume();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.onended = () => {
        if (playing.current === src) {
          playing.current = null;
          listen("");
        }
      };
      const start = Math.max(0, l.a - 300);
      src.start(0, start / 1000, ((l.b || l.a + 4000) - start) / 1000);
      playing.current = src;
      listen(key);
    } catch {
      say("无法试听，请重新选择本地音频。");
    }
  }
  return (
    <dialog
      ref={dialog}
      className="alignDialog"
      aria-label="智能歌词对齐"
      onCancel={close}
    >
      <div className="alignHeading">
        <ScanLine />
        <strong>智能歌词对齐</strong>
        <span className="alignPhase">
          {!buffer ? "选择音频" : !features ? "分析设置" : "核对结果"}
        </span>
        <button aria-label="关闭对齐" onClick={close}>
          <X />
        </button>
      </div>
      {!buffer ? (
        <div className="needAudio">
          {capture ? (
            <div className="captureStatus">
              <strong>
                {direct
                  ? "正在读取并解码 B 站音轨…"
                  : capture.at < 0
                    ? "正在准备视频音频…"
                    : "采集中　" +
                      stamp(capture.at) +
                      " / " +
                      stamp(capture.duration)}
              </strong>
              <progress
                value={Math.max(0, capture.at)}
                max={capture.duration || 1}
              />
              <small>
                {direct
                  ? "无需播放整首。音轨仅在本次对齐中使用。"
                  : "请保持页面在前台，采集完成后会暂停并恢复原进度。"}
              </small>
              <button onClick={close}>取消采集</button>
            </div>
          ) : (
            <>
              {source?.kind === "bili" &&
                (source.direct ? (
                  <>
                    <p>
                      使用当前播放器的音轨地址请求完整音频，读取后自动分析。仅在本次对齐中使用，关闭即释放。
                    </p>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => record(true)}
                    >
                      直读 B 站音轨并分析
                    </button>
                  </>
                ) : (
                  <small>
                    加载视频并启用 1.5.0 版同步扩展后可直读 B 站音轨。
                  </small>
                ))}
              {error && (
                <p className="pink" role="alert">
                  {error}
                </p>
              )}
              <p>
                {source?.kind === "demo"
                  ? "可直接使用当前示例音频。"
                  : "请选择当前练歌标签页，勾选「同时分享标签页音频」。将从头播放一遍并自动分析，只在本页处理声音，不保存画面或上传音频。"}
              </p>
              <button
                className={source?.direct ? "" : "primary"}
                disabled={busy || !source}
                onClick={() => record()}
              >
                {source?.direct ? "改用标签页采集" : "从当前视频获取音频"}
              </button>
              {source?.canSpeed && (
                <label>
                  标签页采集速度{" "}
                  <select
                    value={speed}
                    onChange={(e) => setSpeed(+e.target.value)}
                  >
                    <option value="1">1× 原速</option>
                    <option value="2">2× 快速（精度可能降低）</option>
                  </select>
                </label>
              )}
              <small>
                如果当前视频是纯伴奏，建议选择与视频同步的本地原唱或人声轨。
              </small>
              <input
                ref={input}
                type="file"
                hidden
                accept="audio/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void read(f);
                }}
              />
              <small>{label}</small>
              <button disabled={busy} onClick={() => input.current?.click()}>
                选择本地音频
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <small className="audioInfo">
            {temporary ? (direct ? "B 站直读音轨" : "当前视频音频") : label} ·{" "}
            {stamp(Math.round(buffer.duration * 1000))} ·
            　根据起音与停顿校准已有歌词，混音可能误判为鼓点。试听从句首前 0.3
            秒开始。
          </small>
          <div className="alignControls">
            <label>
              范围
              <select
                value={scope}
                onChange={(e) => {
                  stop();
                  setScope(e.target.value);
                }}
              >
                <option>整首</option>
                <option>本句</option>
                {range[0] !== range[1] && <option>选区</option>}
              </select>
            </label>
            <label>
              策略
              <select
                value={rigid ? "整段平移" : "逐句校准"}
                onChange={(e) => {
                  stop();
                  setRigid(e.target.value === "整段平移");
                }}
              >
                <option>逐句校准</option>
                <option>整段平移</option>
              </select>
            </label>
            <label>
              搜索半径
              <select
                value={radius}
                onChange={(e) => {
                  stop();
                  setRadius(+e.target.value);
                }}
              >
                {[500, 1500, 4000, 10000].map((n) => (
                  <option key={n} value={n}>
                    ±{n / 1000} 秒
                  </option>
                ))}
              </select>
            </label>
            <label>
              <input
                type="checkbox"
                disabled={rigid}
                checked={!rigid && words}
                onChange={(e) => {
                  stop();
                  setWords(e.target.checked);
                }}
              />
              补全逐字时间
            </label>
          </div>
          {rigid && (
            <small>
              根据句首和已有逐字打点估算同一个偏移量，保留时长与间隔。
              {features &&
                guesses.length > 0 &&
                (guesses[0].found
                  ? "建议偏移 " + (guesses[0].start - group[0].a) + " ms。"
                  : "未找到可用的偏移。")}
            </small>
          )}
          {!features ? (
            <div className="alignActions">
              <small>
                共 {group.length} 句 ·
                全程在浏览器分析，保留已有逐字和假名打点。
              </small>
              {progress !== undefined ? (
                <>
                  <progress max={100} value={progress} />
                  分析中 {progress}%<button onClick={close}>取消</button>
                </>
              ) : (
                <button className="primary" onClick={() => analyze()}>
                  开始分析
                </button>
              )}
            </div>
          ) : !features.attacks.length ? (
            <p>
              未检测到清晰起音。请检查音量或换用人声更清楚的音频，歌词未修改。
            </p>
          ) : (
            <>
              <div className="alignReview">
                <div
                  className="alignViews"
                  role="group"
                  aria-label="筛选对齐建议"
                >
                  {views.map((name) => (
                    <button
                      key={name}
                      aria-pressed={view === name}
                      onClick={() => {
                        stop();
                        setView(name);
                      }}
                    >
                      {name} <span>{counts.get(name)}</span>
                    </button>
                  ))}
                </div>
                <div className="alignSelection">
                  <button
                    onClick={() => {
                      stop();
                      pick(strong());
                    }}
                  >
                    {rigid ? "仅选一致偏移" : "仅选明显起音"}
                  </button>
                  <button
                    title="选择整个分析范围"
                    onClick={() => {
                      stop();
                      pick(new Set(guesses.map((_, i) => i)));
                    }}
                  >
                    {view === "全部" ? "全选" : "全选整个范围"}
                  </button>
                  <button
                    title="清空整个分析范围的选择"
                    onClick={() => {
                      stop();
                      pick(new Set());
                    }}
                  >
                    {view === "全部" ? "清空" : "清空整个范围"}
                  </button>
                </div>
              </div>
              <div className="alignList" key={view}>
                {!counts.get(view) && (
                  <p role="status">没有符合此筛选条件的建议。</p>
                )}
                {changes.map(
                  ({ line, next, reason, changed, blocked, hits }, i) => {
                    if (!matches(view, i)) return null;
                    const delta = next.a - line.a;
                    const checked = enabled.has(i);
                    const auditionButton = (l: Line, label: string) => {
                      const key = line.id + label;
                      return (
                        <button
                          aria-label={label + " " + (i + first + 1)}
                          aria-pressed={listening === key}
                          disabled={l.a >= features.duration}
                          onClick={() => audition(l, key)}
                        >
                          {listening === key ? (
                            "停止"
                          ) : (
                            <>
                              <Play />
                              {label}
                            </>
                          )}
                        </button>
                      );
                    };
                    return (
                      <div
                        key={line.id}
                        className={
                          "alignRow " +
                          (blocked
                            ? "conflict"
                            : checked && changed
                              ? "proposed"
                              : "")
                        }
                      >
                        <label>
                          <input
                            type="checkbox"
                            aria-label={"采用第 " + (i + first + 1) + " 句"}
                            checked={checked}
                            onChange={() => {
                              stop();
                              const copy = new Set(enabled);
                              if (checked) copy.delete(i);
                              else copy.add(i);
                              pick(copy);
                            }}
                          />
                          <span>
                            {i + first + 1}　{line.jp}
                          </span>
                        </label>
                        <div className="alignCompare">
                          <time>
                            <span>原始</span>
                            {stamp(line.a)} – {line.b ? stamp(line.b) : "未定"}
                          </time>
                          <time>
                            <span>{checked ? "调整" : "建议"}</span>
                            {checked
                              ? stamp(next.a) +
                                (next.b ? " – " + stamp(next.b) : "")
                              : guesses[i].start < 0
                                ? "早于零点"
                                : stamp(guesses[i].start)}
                          </time>
                        </div>
                        <small>
                          {checked
                            ? blocked
                              ? reason
                              : changed
                                ? (delta
                                    ? (delta > 0 ? "+" : "") + delta + " ms · "
                                    : "") + reason
                                : "无变化"
                            : reason}
                          {checked &&
                            changed &&
                            !guesses[i].strong &&
                            " · 需复听"}
                        </small>
                        <div className="alignAudition">
                          {auditionButton(line, "原句")}
                          {changed && auditionButton(next, "调整后")}
                        </div>
                        {hits > 0 && (
                          <div className="alignCues">
                            {next.cues?.slice(0, -1).map(([off, n], j) => (
                              <span key={off}>
                                {line.jp.slice(off, next.cues![j + 1][0])}{" "}
                                <time>+{n}</time>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  },
                )}
              </div>
              <div className="alignActions">
                <small>
                  将更新 {changed.length} / {group.length} 句 ·
                  仅保存对齐结果，可撤销
                  {blocked.length > 0 && (
                    <span className="pink">
                      {" "}
                      · {blocked.length} 处冲突，请取消冲突行或调整范围
                    </span>
                  )}
                </small>
                <button onClick={close}>取消</button>
                <button
                  className="primary"
                  disabled={!changed.length || !!blocked.length}
                  onClick={() => {
                    stop();
                    apply(changed.map((c) => c.next));
                    close();
                  }}
                >
                  应用对齐
                </button>
              </div>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </dialog>
  );
}
