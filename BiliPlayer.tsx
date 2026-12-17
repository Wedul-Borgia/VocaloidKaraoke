import {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import { Play } from "lucide-react";
import { bilibili } from "./model.ts";

export type BiliControl = {
  seek: (ms: number, play: boolean) => void;
  pause: () => void;
};
const origin = "https://player.bilibili.com";
type Props = {
  videoKey: string;
  initial: number;
  control: Ref<BiliControl>;
  sync: (ms: number) => void;
  length: (duration: number) => void;
  status: (node: React.ReactNode) => void;
};
export function BiliPlayer({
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
  const callbacks = useRef({ sync, length });
  callbacks.current = { sync, length };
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
    function receive(e: MessageEvent) {
      const d = e.data;
      if (
        e.origin !== origin ||
        e.source !== frame.current?.contentWindow ||
        d?.channel !== "uta-progress" ||
        !Number.isFinite(d.ms) ||
        d.ms < 0
      )
        return;
      active.current = false;
      setExact(true);
      setRunning(!d.paused);
      setBlocked(!!d.blocked);
      update(d.ms);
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
            <small>浏览器阻止了自动播放，请点击视频内的播放键。</small>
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

