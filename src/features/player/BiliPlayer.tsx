import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import type { Segment } from "../../domain/practice.ts";
import { readBiliAudio } from "../alignment/direct-audio";
import { Play } from "lucide-react";
import { bilibili } from "../../domain/model.ts";

export type BiliControl = {
  audio: (signal: AbortSignal) => Promise<ArrayBuffer>;
  seek: (ms: number, play: boolean) => void;
  pause: () => void;
  resume: () => void;
  setRate: (rate: number) => void;
  mute: () => void;
};
const origin = "https://player.bilibili.com";
export type BiliState = {
  directAudio: boolean;
  ended: boolean;
  running: boolean;
  rate?: number;
  muted?: boolean;
  blocked: boolean;
};
type Props = {
  onState: (state: BiliState) => void;
  locked: boolean;
  loop?: Segment;
  videoKey: string;
  initial: number;
  control: Ref<BiliControl>;
  sync: (ms: number) => void;
  length: (duration: number) => void;
  status: (node: React.ReactNode) => void;
};
export function BiliPlayer({
  onState,
  locked,
  loop,
  videoKey,
  initial,
  control,
  sync,
  length,
  status,
}: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [request, load] = useState<{ ms: number; id: number } | null>(null);
  const [exact, setExact] = useState(false),
    [running, setRunning] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const position = useRef(initial),
    anchor = useRef(0),
    active = useRef(false);
  const callbacks = useRef({ sync, length, onState, loop });
  callbacks.current = { sync, length, onState, loop };
  const advanced = useRef(false);
  function update(ms: number) {
    position.current = Math.max(0, Math.round(ms));
    callbacks.current.sync(position.current);
  }
  function run(enabled: boolean) {
    anchor.current = performance.now() - position.current;
    active.current = enabled;
    setRunning(enabled);
  }
  function send(action: string, ms?: number) {
    frame.current?.contentWindow?.postMessage(
      { channel: "uta-control", action, ms },
      origin,
    );
  }
  function start(ms: number) {
    run(false);
    setExact(false);
    setBlocked(false);
    load((old) => ({ ms, id: (old?.id ?? 0) + 1 }));
  }
  useImperativeHandle(control, () => ({
    audio: (signal) => readBiliAudio(frame.current, signal),
    resume() {
      send(advanced.current ? "play" : "playAt", position.current);
    },
    setRate(rate) {
      send("rate", rate);
    },
    mute() {
      send("mute");
    },
    seek(ms, play) {
      update(ms);
      if (exact) send(play ? "playAt" : "cue", ms);
      else if (play) start(ms);
      else run(false);
    },
    pause() {
      if (exact) send("pause");
      else run(false);
    },
  }));
  useEffect(() => {
    if (!request) return;
    let previous = false;
    function receive(e: MessageEvent) {
      const d = e.data;
      if (
        e.origin !== origin ||
        e.source !== frame.current?.contentWindow ||
        d?.channel !== "uta-progress" ||
        !Number.isFinite(d.ms) ||
        typeof d.paused !== "boolean" ||
        d.ms < 0
      )
        return;
      active.current = false;
      setExact(true);
      setRunning(!d.paused);
      setBlocked(!!d.blocked);
      advanced.current = d.controls === 2;
      const { loop, onState } = callbacks.current;
      onState({
        ended: d.ended === true,
        directAudio: d.directAudio === true,
        running: !d.paused,
        blocked: !!d.blocked,
        rate: advanced.current ? d.rate : undefined,
        muted: advanced.current ? d.muted : undefined,
      });
      if (
        loop &&
        loop.b > loop.a &&
        ((!d.paused && d.ms >= loop.b) ||
          (previous && d.paused && d.duration > 0 && d.ms >= d.duration - 50))
      ) {
        const target = loop.advance ? loop.advance() : loop.a;
        send(target === null ? "cue" : "playAt", target ?? loop.a);
        update(target ?? loop.a);
      } else update(d.ms);
      previous = !d.paused;
      if (Number.isFinite(d.duration) && d.duration > 0)
        callbacks.current.length(Math.round(d.duration));
    }
    window.addEventListener("message", receive);
    const timer = setInterval(() => {
      if (active.current) update(performance.now() - anchor.current);
    }, 100);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", receive);
    };
  }, [request]);
  useEffect(() => {
    if (!request) {
      status(null);
      return;
    }
    status(
      exact ? (
        <div className="biliSync">
          <small>已同步 B 站进度 · {running ? "播放中" : "已暂停"}</small>
          {blocked && (
            <small>
              浏览器阻止了自动播放，已解锁画面，请点击视频内的播放键。
            </small>
          )}
        </div>
      ) : (
        <div className="biliSync">
          <small>歌词按估算时间推进。暂停视频时请同步暂停歌词。</small>
          <div className="tools">
            <button onClick={() => run(!active.current)}>
              {running ? "暂停歌词" : "继续歌词"}
            </button>
            {[-1, 1].map((n) => (
              <button
                key={n}
                onClick={() => {
                  update(position.current + n * 1000);
                  run(active.current);
                }}
              >
                {n < 0 ? "歌词 −1 秒" : "歌词 +1 秒"}
              </button>
            ))}
          </div>
          <details>
            <summary>如何精确同步？</summary>在 Chrome 或 Edge
            的扩展管理页开启开发者模式，加载项目中的 bili-sync
            文件夹，刷新练习页。扩展会让歌词跟随视频暂停、拖动与倍速。
          </details>
        </div>
      ),
    );
  }, [request, exact, running, blocked]);
  if (!request)
    return (
      <button className="primary" onClick={() => start(position.current)}>
        <Play />
        加载并播放 B 站视频
      </button>
    );
  return (
    <iframe
      ref={frame}
      key={request.id}
      title="哔哩哔哩"
      sandbox="allow-scripts allow-same-origin allow-presentation"
      inert={locked}
      tabIndex={locked ? -1 : 0}
      src={bilibili(videoKey, request.ms)}
      allowFullScreen
      allow="autoplay; fullscreen"
      onLoad={() => {
        send("init", request.ms);
        if (!exact) run(true);
      }}
    />
  );
}
