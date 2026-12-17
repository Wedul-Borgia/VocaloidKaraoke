import { Furigana } from "./Furigana.tsx";
import { useEffect, useRef, useState } from "react";
import {
  Play,
  Pause,
  Repeat2,
  ExternalLink,
  RotateCcw,
  Maximize,
} from "lucide-react";
import { BiliPlayer, type BiliControl } from "./BiliPlayer";
import { clock, type Version, type Line } from "./model.ts";
import { melody } from "./audio";
type YTPlayer = {
  getCurrentTime(): number;
  getDuration(): number;
  seekTo(t: number, allow: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  getAvailablePlaybackRates(): number[];
  setPlaybackRate(n: number): void;
  getPlayerState(): number;
  destroy(): void;
};
declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: object) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}
let yt: Promise<void> | undefined;
function youtube() {
  if (window.YT?.Player) return Promise.resolve();
  return (yt ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    window.onYouTubeIframeAPIReady = resolve;
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => {
      yt = undefined;
      reject();
    };
    document.head.append(script);
  }));
}
export type Control = {
  jump: (t: number, play?: boolean) => void;
  pause: () => void;
  read: () => number;
  duration: () => number;
};
type Props = {
  v: Version;
  start: number;
  line?: Line;
  loop?: Line;
  repeat: () => void;
  controller: { current: Control | null };
  tick: (t: number) => void;
  save: (t: number) => void;
  kana: boolean;
  zh: boolean;
};
export function Player({
  v,
  start,
  line,
  loop,
  repeat,
  controller,
  tick,
  save,
  kana,
  zh,
}: Props) {
  const demo = v.key === "demo",
    bili = !demo && !v.key.startsWith("yt:");
  const [loaded, setLoad] = useState(demo),
    [ready, setReady] = useState(false),
    [msg, message] = useState("");
  const [pos, setPos] = useState(start),
    [duration, length] = useState(0),
    [rates, setRates] = useState<number[]>([]),
    [playing, play] = useState(false);
  const biliRef = useRef<BiliControl>(null);
  const [biliStatus, setBiliStatus] = useState<React.ReactNode>(null);
  const frame = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    audio = useRef<HTMLAudioElement>(null),
    api = useRef<YTPlayer | null>(null);
  const at = useRef(start),
    last = useRef(start),
    latest = useRef({ loop, tick, save });
  latest.current = { loop, tick, save };
  const [sweep, setSweep] = useState(0);
  function sync(ms: number) {
    // A seek or loop must reset the fill immediately, without animating backwards.
    if (ms < at.current - 5 || ms > at.current + 350) setSweep((n) => n + 1);
    at.current = Math.round(ms);
    setPos(at.current);
    latest.current.tick(at.current);
    if (Math.abs(last.current - ms) >= 2500) {
      last.current = at.current;
      latest.current.save(at.current);
    }
  }
  function seek(ms: number, play = true) {
    if (bili) {
      biliRef.current?.seek(ms, play);
      return;
    }
    if (demo && audio.current) audio.current.currentTime = ms / 1000;
    else api.current?.seekTo(ms / 1000, true);
    sync(ms);
  }
  function pause() {
    if (bili) {
      biliRef.current?.pause();
      return;
    }
    if (demo) audio.current?.pause();
    else api.current?.pauseVideo();
  }
  function toggle() {
    if (playing) pause();
    else if (demo) void audio.current?.play();
    else api.current?.playVideo();
  }
  controller.current = {
    jump: seek,
    pause,
    duration: () => duration,
    read: () => at.current,
  };
  useEffect(() => {
    if (!loaded || bili) return;
    let alive = true,
      player: YTPlayer | undefined,
      url = "";
    const timeout = setTimeout(() => {
      if (alive && !demo && !api.current)
        message("加载超时，可打开原站或重试。");
    }, 12000);
    if (demo) {
      const el = audio.current!;
      url = melody();
      el.src = url;
      el.onloadedmetadata = () => {
        el.currentTime = Math.min(15, at.current / 1000);
        length(15000);
        setRates([0.5, 0.75, 1, 1.25]);
        setReady(true);
      };
    } else
      youtube()
        .then(() => {
          if (!alive) return;
          const div = document.createElement("div");
          frame.current!.replaceChildren(div);
          player = new window.YT!.Player(div, {
            videoId: v.key.slice(3),
            playerVars: {
              origin: location.origin,
              start: Math.floor(at.current / 1000),
              playsinline: 1,
            },
            events: {
              onReady: () => {
                if (alive && player) {
                  api.current = player;
                  setRates(player.getAvailablePlaybackRates());
                  setReady(true);
                  message("");
                }
              },
              onError: () => {
                if (alive) {
                  clearTimeout(timeout);
                  api.current = null;
                  setReady(false);
                  message("视频不可用或不允许嵌入，请打开原站。");
                }
              },
            },
          });
        })
        .catch(() => {
          if (alive) message("无法连接 YouTube，可打开原站或重试。");
        });
    return () => {
      alive = false;
      clearTimeout(timeout);
      player?.destroy();
      api.current = null;
      if (url) URL.revokeObjectURL(url);
    };
  }, [loaded]);
  useEffect(() => {
    if (!ready) return;
    let previous = false;
    const h = setInterval(() => {
      const a = audio.current!,
        p = api.current;
      if (!demo && !p) return;
      const t = (demo ? a.currentTime : p!.getCurrentTime()) * 1000;
      const running = demo ? !a.paused : p!.getPlayerState() === 1;
      const ended = demo ? a.ended : p!.getPlayerState() === 0;
      const l = latest.current.loop;
      if (!demo) length(Math.round(p!.getDuration() * 1000));
      if (l && l.b > l.a && ((running && t >= l.b) || (ended && previous))) {
        seek(l.a);
        if (!running) {
          if (demo) void a.play();
          else p?.playVideo();
        }
      } else if (running || previous || demo || p!.getPlayerState() === 2)
        sync(t);
      if (previous && !running) latest.current.save(at.current);
      previous = running;
      play(running);
    }, 80);
    return () => clearInterval(h);
  }, [ready]);
  useEffect(() => {
    const flush = () => latest.current.save(at.current);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  const url = v.url ? new URL(v.url) : null;
  if (url) url.searchParams.set("t", String(Math.floor(pos / 1000)));
  return (
    <>
      <div className="stage" ref={stage}>
        <div className="screen art">
          {demo ? (
            <audio ref={audio} />
          ) : bili ? (
            <BiliPlayer
              videoKey={v.key}
              initial={start}
              control={biliRef}
              sync={sync}
              length={length}
              status={setBiliStatus}
            />
          ) : !loaded ? (
            <button className="primary" onClick={() => setLoad(true)}>
              <Play />
              加载 YouTube 视频
            </button>
          ) : (
            <div className="yt" ref={frame} />
          )}
        </div>
        <div className="lyrics">
          {line ? (
            <>
              {line.jp ? (
                <span
                  className="karaoke"
                  key={line.id + "-" + sweep}
                  style={
                    {
                      "--elapsed": Math.max(0, pos - line.a),
                    } as React.CSSProperties
                  }
                >
                  <Furigana
                    text={line.jp}
                    manual={line.kana}
                    line={line}
                    duration={duration}
                    kana={kana}
                    warn
                  />
                </span>
              ) : (
                line.note || "♪"
              )}
              {zh && <small>{line.zh}</small>}
            </>
          ) : (
            <span>♪</span>
          )}
        </div>
        {ready && (
          <>
            <div className="timeline">
              <small>{clock(pos)}</small>
              <input
                aria-label="播放进度"
                type="range"
                min={0}
                max={duration || 1}
                step={10}
                value={pos}
                onChange={(e) => seek(+e.target.value)}
              />
              <small>{clock(duration)}</small>
            </div>
            <div className="tools">
              <button className="primary" onClick={toggle}>
                {playing ? <Pause /> : <Play />}
                {playing ? "暂停" : "播放"}
              </button>
              <button
                title="回退 3 秒"
                onClick={() => seek(Math.max(0, pos - 3000))}
              >
                <RotateCcw />
                3s
              </button>
              <button className={loop ? "active" : ""} onClick={repeat}>
                <Repeat2 />
                循环
              </button>
              {rates.length > 1 && (
                <select
                  aria-label="倍速"
                  defaultValue={1}
                  onChange={(e) => {
                    if (demo) audio.current!.playbackRate = +e.target.value;
                    else api.current?.setPlaybackRate(+e.target.value);
                  }}
                >
                  {rates.map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              )}
              <button
                title="全屏"
                onClick={() =>
                  document.fullscreenElement
                    ? document.exitFullscreen()
                    : stage.current?.requestFullscreen()
                }
              >
                <Maximize />
              </button>
            </div>
          </>
        )}
      </div>
      {biliStatus}
      {!demo && (
        <div className="row">
          <small>
            {msg ||
              (bili
                ? biliStatus
                  ? "歌词时间 " + clock(pos)
                  : "点歌词可从该句开始播放。"
                : !loaded
                  ? "点击加载后才连接平台。"
                  : "")}
          </small>
          {msg && (
            <button
              onClick={() => {
                setLoad(false);
                message("");
              }}
            >
              重新加载
            </button>
          )}
          <a className="link" target="_blank" rel="noreferrer" href={url!.href}>
            <ExternalLink />
            打开原站 {clock(pos)}
          </a>
        </div>
      )}
    </>
  );
}
