import { localFile } from "../../browser/store";
import { mediaPattern, videoFile } from "../../domain/media";
import { HideCompanion } from "../companion/CompanionProvider";
import type { Feedback } from "../companion/Feedback";
import {
  StageCompanion,
  StagePlacement,
  useStagePartner,
} from "../companion/StageCompanion";
import { Hint } from "@/components/ui/tooltip";
import {lyricAtTime,type Segment} from "../../domain/practice.ts";
import { usePracticeTime } from "./usePracticeTime";
import { PlayerCaptions } from "./PlayerCaptions";
import { useKtv, KtvHeader, KtvLyrics } from "./Ktv.tsx";
import {
  type CSSProperties,
  useId,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  useMemo,
} from "react";
import {
  Play,
  Pause,
  Repeat2,
  ExternalLink,
  RotateCcw,
  SkipBack,
  SkipForward,
  Maximize,
  Settings2,
  Lock,
  LockOpen,
  Volume2,
  VolumeX,
} from "lucide-react";
import { BiliPlayer, type BiliControl, type BiliState } from "./BiliPlayer";
import { clock, type Version, type Line } from "../../domain/model.ts";
import { melody } from "./audio";
type YTPlayer = {
  getPlaybackRate(): number;
  isMuted(): boolean;
  getVolume(): number;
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
type SampleSeries = {
  pass: number;
  count: number;
  gap?: number;
  allowPause?: boolean;
  echo?: { start: number; onTick: (position: number | null) => void };
  onPass: (pass: number) => void;
  onGap?: () => void;
  onComplete?: () => void;
};
export type Control = {
  videoSource: () => import("../alignment/video-audio.ts").VideoSource;
  sample: (
    start: number,
    end: number,
    rewind?: boolean,
    series?: SampleSeries,
  ) => boolean;
  stopSample: () => void;
  playback: () => { rate: number; rates: number[]; running: boolean };
  setSpeed: (rate: number) => void;
  toggle: () => void;
  jump: (t: number, play?: boolean) => void;
  startAt: (ms: number) => boolean;
  pause: () => void;
  read: () => number;
  duration: () => number;
};
type Props = {
  accompany?: "sing" | "hidden";
  feedback?: Feedback;
  trainingCaption?: React.ReactNode;
  settings: React.ReactNode;
  offset: number;
  title: string;
  toggleKana: () => void;
  toggleZh: () => void;
  cancelLoop: () => void;
  lookup?: { current: ((offset: number) => void) | null };
  v: Version;
  start: number;
  line?: Line;
  loop?: Segment;
  navigation?: {
    practice: boolean;
    previous?: Line;
    next?: Line;
    move: (l: Line, playing: boolean) => void;
  };
  repeat: () => void;
  controller: { current: Control | null };
  onPractice?: (key: string, day: number, ms: number) => void;
  onSampleEnd?: () => void;
  onAvailable?: (ready: boolean) => void;
  tick: (t: number) => void;
  save: (t: number) => void;
  kana: boolean;
  zh: boolean;
};
export function Player({
  accompany,
  feedback,
  trainingCaption,
  settings,
  offset,
  title,
  toggleKana,
  toggleZh,
  cancelLoop,
  navigation,
  lookup,
  v,
  start,
  line,
  loop,
  repeat,
  controller,
  onPractice,
  onSampleEnd,
  onAvailable,
  tick,
  save,
  kana,
  zh,
}: Props) {
  const local = v.key.startsWith("local:");
  const video = v.key.startsWith("local:video:");
  const [reloadMedia, reload] = useState(0);
  const nativeMedia = local || v.key === "demo",
    bili = !nativeMedia && !v.key.startsWith("yt:");
  const [loaded, setLoad] = useState(nativeMedia),
    [ready, setReady] = useState(false),
    [msg, message] = useState("");
  const [pos, setPos] = useState(start),
    [duration, length] = useState(0),
    [rates, setRates] = useState<number[]>([]),
    [playing, play] = useState(false);
  const [biliState, setBiliState] = useState<BiliState>();
  const available = ready || !!(biliState && !biliState.blocked);
  useEffect(() => {
    onAvailable?.(available);
  }, [available, onAvailable]);
  const [options, setOptions] = useState(false);
  const optionsId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  function positionPanel() {
    const anchor = trigger.current,
      box = panel.current;
    if (!anchor || !box) return;
    const rect = anchor.getBoundingClientRect();
    const w = document.documentElement.clientWidth,
      h = window.innerHeight;
    const width = Math.min(354, w - 16);
    const above = rect.top - 18,
      below = h - rect.bottom - 18;
    // Prefer the side of the player so the middle of the video remains visible.
    const x = Math.max(
      8,
      Math.min(w - width - 8, rect.left + rect.width / 2 - 38),
    );
    const up = above >= 220 || above >= below;
    const video = stage.current
      ?.querySelector(".screen")
      ?.getBoundingClientRect();
    const coversVideo = video && x < video.left + video.width * 0.7;
    // In a single-column layout, scroll the options instead of hiding the video.
    const available =
      coversVideo && up
        ? Math.min(above, Math.max(150, rect.top - video.bottom - 14))
        : up
          ? above
          : below;
    Object.assign(box.style, {
      width: width + "px",
      left: x + "px",
      top: up ? "auto" : rect.bottom + 10 + "px",
      bottom: up ? h - rect.top + 10 + "px" : "auto",
      maxHeight: Math.max(0, available) + "px",
    });
  }
  useEffect(() => {
    if (!options) return;
    const anchor = trigger.current,
      box = panel.current;
    if (!anchor || !box) return;
    const reposition = (e: Event) => {
      if (e.target instanceof Node && box.contains(e.target)) return;
      const rect = anchor.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= innerHeight) box.hidePopover();
      else positionPanel();
    };
    const blur = () => {
      if (document.activeElement instanceof HTMLIFrameElement)
        box.hidePopover();
    };
    const escape = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        !document.querySelector("[role=alertdialog],.songFinder") &&
        box.matches(":popover-open")
      ) {
        e.stopPropagation();
        e.preventDefault();
        box.hidePopover();
        anchor.focus({ preventScroll: true });
      }
    };
    const observer = new ResizeObserver(positionPanel);
    observer.observe(anchor.parentElement!);
    observer.observe(stage.current!);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", escape, true);
    };
  }, [options]);
  const [guard, setGuard] = useState(true);
  const locked = !!biliState && guard && !biliState.blocked;
  const biliRef = useRef<BiliControl>(null);
  const [biliStatus, setBiliStatus] = useState<React.ReactNode>(null);
  const frame = useRef<HTMLDivElement>(null),
    stage = useRef<HTMLDivElement>(null),
    audio = useRef<HTMLAudioElement>(null),
    api = useRef<YTPlayer | null>(null);
  // During a response the transport controls the silent clock, not the media.
  const [responding, setResponding] = useState<boolean | null>(null);
  const running = responding ?? playing;
  const ktv = useKtv(stage, running);
  const partner = useStagePartner(accompany === "sing");
  const showPartner = partner && partner.side !== "off" && (!ktv.active || ktv.prefs.partner);
  const feedbackEnabled =
    !!partner && partner.side !== "off" && partner.prefs.feedback !== false;
  useEffect(() => {
    if (!feedbackEnabled) feedback?.dismiss();
  }, [feedbackEnabled, feedback]);
  // On phones the screen and transport pin separately as captions scroll by.
  // Playback controls can wrap when a Bilibili extension connects.
  useLayoutEffect(() => {
    const root = stage.current;
    const room = root?.closest<HTMLElement>(".practice");
    const screen = root?.querySelector<HTMLElement>(".screen");
    const transport = root?.querySelector<HTMLElement>(".transport");
    if (ktv.active || !room || !screen || !transport) return;
    const media = matchMedia("(max-width:940px)");
    const measure = () => {
      if (!media.matches) return;
      const video = screen.offsetHeight,
        controls = transport.offsetHeight;
      room.style.setProperty("--screen-h", video + "px");
      room.style.setProperty("--controls-h", controls + "px");
    };
    const watcher = new ResizeObserver(measure);
    watcher.observe(screen);
    watcher.observe(transport);
    measure();
    return () => watcher.disconnect();
  }, [ktv.active]);
  function enterFullscreen() {
    if (loop?.advance) cancelLoop();
    panel.current?.hidePopover();
    ktv.enter();
  }
  const lyrics = useMemo(() => v.lines.filter((l) => l.jp.trim()), [v.lines]);
  const cueAt=useMemo(()=>lyricAtTime(lyrics),[lyrics]);
  const cueMarks=useMemo(()=>{
    if(!duration)return "none";
    const marks:string[]=[];
    let previous=0;
    for(const line of lyrics){
      const percent=100*(line.a-offset)/duration;
      if(percent-previous<2||percent>=99)continue;
      const x=percent.toFixed(3)+"%";
      marks.push(`transparent ${x}, var(--panel) ${x} calc(${x} + 1px), transparent calc(${x} + 1px)`);
      previous=percent;
    }
    return marks.length?`linear-gradient(90deg,${marks.join(",")})`:"none";
  },[lyrics,offset,duration]);
  const capturing = useRef(false);
  const biliEnded = useRef(false);
  const biliRate = useRef(1);
  const at = useRef(start),
    last = useRef(start),
    latest = useRef({ loop, tick, save });
  latest.current = { loop, tick, save };
  const [sweep, setSweep] = useState(0);
  const sampleRange = useRef<{
    start: number;
    end: number;
    started: boolean;
    requested: number;
    rewind: boolean;
    series?: SampleSeries;
    timer?: number;
    response?: { position: number; rate: number; since: number | null };
  } | null>(null);
  useEffect(
    () => () => {
      window.clearTimeout(sampleRange.current?.timer);
      sampleRange.current = null;
    },
    [v.key],
  );
  usePracticeTime(
    v.key,
    running,
    () =>
      sampleRange.current?.response?.position ??
      controller.current?.read() ??
      0,
    onPractice,
  );
  function nextPass(segment: NonNullable<typeof sampleRange.current>) {
    const { series } = segment;
    if (!series || sampleRange.current !== segment) return;
    window.clearTimeout(segment.timer);
    sampleRange.current = null;
    const next = { ...series, pass: series.pass + 1 };
    if (
      controller.current?.sample(
        segment.start,
        segment.end,
        segment.rewind,
        next,
      )
    ) {
      series.onPass(next.pass);
    } else onSampleEnd?.();
  }
  type Sample = NonNullable<typeof sampleRange.current>;
  function finishPass(segment: Sample) {
    const { series } = segment;
    if (series && series.pass < series.count) {
      series.onGap?.();
      segment.timer = window.setTimeout(
        () => nextPass(segment),
        series.gap ?? 400,
      );
      pauseMedia();
    } else {
      pause();
      if (segment.rewind) seek(segment.start, false);
      series?.onComplete?.();
    }
  }
  function advanceResponse(segment: Sample) {
    const response = segment.response;
    const echo = segment.series?.echo;
    if (
      sampleRange.current !== segment ||
      !response ||
      response.since === null ||
      !echo
    )
      return;
    const now = performance.now();
    response.position += (now - response.since) * response.rate;
    response.since = now;
    if (response.position >= segment.end) {
      segment.response = undefined;
      setResponding(null);
      echo.onTick(null);
      finishPass(segment);
      return;
    }
    echo.onTick(response.position);
    segment.timer = window.setTimeout(() => advanceResponse(segment), 40);
  }
  function sync(ms: number) {
    const segment = sampleRange.current;
    if (segment) {
      if (segment.response || segment.timer !== undefined) return;
      if (ms >= segment.start - 100 && ms < segment.end) segment.started = true;
      // Short segments can finish between two iframe progress reports.
      if (
        ms >= segment.end &&
        (segment.started ||
          ms - segment.end < 300 ||
          performance.now() - segment.requested > 1000)
      ) {
        const echo = segment.series?.echo;
        if (echo) {
          const rate = nativeMedia
            ? audio.current?.playbackRate
            : bili
              ? biliRate.current
              : api.current?.getPlaybackRate();
          segment.response = {
            position: echo.start,
            rate: rate || 1,
            since: performance.now(),
          };
          pauseMedia();
          setResponding(true);
          advanceResponse(segment);
          return;
        }
        finishPass(segment);
        if (segment.rewind || segment.timer !== undefined) return;
      }
    }
    // A seek or loop must reset the fill immediately, without animating backwards.
    if (ms < at.current - 5 || ms > at.current + 350) setSweep((n) => n + 1);
    at.current = Math.round(ms);
    setPos(at.current);
    latest.current.tick(at.current);
    if (!capturing.current && Math.abs(last.current - ms) >= 2500) {
      last.current = at.current;
      latest.current.save(at.current);
    }
  }
  function clearSample() {
    if (!sampleRange.current) return;
    window.clearTimeout(sampleRange.current.timer);
    if (sampleRange.current.response) {
      setResponding(null);
      sampleRange.current.series?.echo?.onTick(null);
    }
    sampleRange.current = null;
    onSampleEnd?.();
  }
  function seek(ms: number, play = true) {
    clearSample();
    seekMedia(ms, play);
  }
  function seekMedia(ms: number, play: boolean) {
    if (bili) {
      biliRef.current?.seek(ms, play);
      return;
    }
    if (nativeMedia && audio.current) audio.current.currentTime = ms / 1000;
    else api.current?.seekTo(ms / 1000, true);
    sync(ms);
  }
  function pause() {
    clearSample();
    pauseMedia();
  }
  function pauseMedia() {
    if (bili) {
      biliRef.current?.pause();
      return;
    }
    if (nativeMedia) {
      audio.current?.pause();
      play(false);
    }
    else api.current?.pauseVideo();
  }
  async function playDemo() {
    try {
      await audio.current?.play();
      message("");
    } catch (error) {
      // A pause can cancel a pending play request before audio starts.
      if (error instanceof DOMException && error.name === "AbortError") return;
      message(local ? "本地媒体播放失败，请检查格式。" : "示例音频播放失败，请重新点击播放。");
    }
  }
  function toggle() {
    // A training pause keeps the active cue and pass. A normal word preview
    // still ends when the user takes control of the transport.
    const segment = sampleRange.current;
    if (trainingCaption && !segment && !playing) return repeat();
    const resume = segment?.series?.allowPause;
    if (segment?.response) {
      const clock = segment.response;
      if (clock.since !== null) {
        window.clearTimeout(segment.timer);
        clock.since = null;
        setResponding(false);
      } else {
        clock.since = performance.now();
        setResponding(true);
        advanceResponse(segment);
      }
      return;
    }
    if (resume && segment.timer !== undefined) return nextPass(segment);
    if (playing) return resume ? pauseMedia() : pause();
    if (!resume) clearSample();
    if (bili) biliRef.current?.resume();
    else if (nativeMedia) void playDemo();
    else api.current?.playVideo();
  }
  function navigate(target?: Line) {
    if (!target) return;
    if (ktv.active) jumpLine(target);
    else navigation?.move(target, nativeMedia && audio.current ? !audio.current.paused : playing);
  }
  function scrub(ms: number) {
    if (trainingCaption) {
      const segment = sampleRange.current;
      if (!segment) return;
      const { response, series } = segment;
      if (response && series?.echo) {
        response.position = Math.min(
          segment.end - 1,
          Math.max(series.echo.start, ms),
        );
        series.echo.onTick(response.position);
      } else if (segment.timer === undefined) {
        seekMedia(
          Math.min(segment.end - 1, Math.max(segment.start, ms)),
          playing,
        );
      }
      return;
    }
    if (loop && (ms < loop.a || ms >= loop.b)) cancelLoop();
    seek(ms, playing);
  }
  useEffect(() => {
    if (!navigation || ktv.active || !(ready || biliState)) return;
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        document.querySelector("dialog[open],[role=alertdialog],.songFinder") ||
        !(e.target instanceof HTMLElement) ||
        e.target.closest(
          "input,textarea,select,[contenteditable],summary,[role=slider]",
        )
      )
        return;
      const k = e.key.toLowerCase();
      if (k === " " && !e.target.closest("button,a")) toggle();
      else if (k === "arrowleft") navigate(navigation?.previous);
      else if (k === "arrowright") navigate(navigation?.next);
      else if (k === "r") repeat();
      else if (k === "f") enterFullscreen();
      else if (k === "k") toggleKana();
      else if (k === "c") toggleZh();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  controller.current = {
    playback: () => ({
      rate: nativeMedia
        ? (audio.current?.playbackRate ?? 1)
        : bili
          ? biliRate.current
          : (api.current?.getPlaybackRate() ?? 1),
      rates: bili
        ? biliState?.rate === undefined
          ? []
          : [0.5, 0.75, 1]
        : rates,
      running: nativeMedia ? !!audio.current && !audio.current.paused : playing,
    }),
    setSpeed(rate) {
      if (nativeMedia && audio.current) audio.current.playbackRate = rate;
      else if (bili) {
        if (biliState?.rate !== undefined) biliRef.current?.setRate(rate);
      } else api.current?.setPlaybackRate(rate);
    },
    videoSource: () => {
      const previous = at.current;
      return {
        kind: nativeMedia ? "demo" : bili ? "bili" : "youtube",
        duration,
        demoUrl: audio.current?.src,
        direct:
          bili && biliState?.directAudio ? biliRef.current?.audio : undefined,
        canSpeed: bili && biliState?.rate !== undefined,
        actualRate: () =>
          bili ? biliRate.current : (api.current?.getPlaybackRate() ?? 1),
        problem: () => {
          if (bili && !biliState)
            return "请先加载 B 站视频并连接歌词同步扩展。";
          if (!bili && !nativeMedia && !api.current) return "请先加载 YouTube 视频。";
          if (biliState?.blocked)
            return "请先在视频里点击播放，允许浏览器播放视频。";
          if (
            biliState?.muted ||
            api.current?.isMuted() ||
            api.current?.getVolume() === 0
          )
            return "视频处于静音状态，请调整播放器声音后重试。";
          if ((biliState?.rate ?? api.current?.getPlaybackRate() ?? 1) !== 1)
            return "请先将播放器设为 1× 倍速。";
          return "";
        },
        position: () => at.current,
        ended: () =>
          bili ? biliEnded.current : api.current?.getPlayerState() === 0,
        play: (speed = 1) => {
          if (speed !== 1) biliRef.current?.setRate(speed);
          capturing.current = true;
          biliEnded.current = false;
          seek(0, true);
          if (!bili) api.current?.playVideo();
        },
        restore: () => {
          pause();
          if (bili && biliState?.rate !== undefined)
            biliRef.current?.setRate(biliState.rate);
          seek(previous, false);
          capturing.current = false;
          last.current = previous;
          latest.current.save(previous);
        },
      };
    },
    stopSample: () => {
      if (sampleRange.current) pause();
    },
    sample: (start, end, rewind = false, series) => {
      if (!(ready || biliState) || end <= start) return false;
      seek(start, true);
      const segment = {
        start,
        end,
        started: nativeMedia,
        series,
        rewind,
        requested: performance.now(),
      };
      sampleRange.current = segment;
      if (nativeMedia) {
        const check = () => {
          if (sampleRange.current !== segment || !audio.current) return;
          if (audio.current.currentTime * 1000 >= end) {
            if (rewind) return sync(end);
            pause();
            audio.current.currentTime = end / 1000;
            sync(end);
          } else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      }
      if (nativeMedia) void playDemo();
      else if (!bili) api.current?.playVideo();
      return true;
    },
    jump: seek,
    startAt(ms) {
      if (!(ready || biliState)) return false;
      seek(ms, true);
      if (nativeMedia) void playDemo();
      else if (!bili) api.current?.playVideo();
      return true;
    },
    toggle,
    pause,
    duration: () => duration,
    read: () =>
      nativeMedia && audio.current
        ? Math.round(audio.current.currentTime * 1000)
        : api.current
          ? Math.round(api.current.getCurrentTime() * 1000)
          : at.current,
  };
  useEffect(() => {
    if (!loaded || bili) return;
    let alive = true,
      player: YTPlayer | undefined,
      url = "";
    const timeout = setTimeout(() => {
      if (alive && !nativeMedia && !api.current)
        message("加载超时，可打开原站或重试。");
    }, 12000);
    if (nativeMedia) {
      const el = audio.current!;
      if (local) {
        setReady(false);
        message("正在读取本地文件…");
        el.onerror = () => { if (alive) { setReady(false); message("无法解码，请关联浏览器支持的文件。"); } };
        localFile(v.key).then(file => {
          if (!alive) return;
          if (!file) return message("此浏览器没有媒体文件，请重新关联。");
          url = URL.createObjectURL(file);
          el.src = url;
        }).catch(() => {if (alive) message("读取本地文件失败。");});
      } else {
        url = melody();
        el.src = url;
      }
      el.onloadedmetadata = () => {
        if (!alive) return;
        // MediaRecorder WebM files may omit duration until the first seek.
        if (local && !Number.isFinite(el.duration)) {
          el.ondurationchange = () => {
            if (Number.isFinite(el.duration)) initialize();
          };
          el.onseeked = () => {
            if (!Number.isFinite(el.duration)) message("无法读取时长，请重新关联带时长信息的文件。");
          };
          el.currentTime = 1e9;
          return;
        }
        initialize();
      };
      function initialize() {
        if (!alive) return;
        el.ondurationchange = el.onseeked = null;
        el.currentTime = Math.min(el.duration, at.current / 1000);
        length(local ? Math.round(el.duration * 1000) : 15000);
        message("");
        setRates([0.5, 0.75, 1, 1.25]);
        setReady(true);
      }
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
  }, [loaded, reloadMedia]);
  useEffect(() => {
    if (!ready) return;
    let previous = false;
    const h = setInterval(() => {
      const a = audio.current!,
        p = api.current;
      if (!nativeMedia && !p) return;
      const t = (nativeMedia ? a.currentTime : p!.getCurrentTime()) * 1000;
      const running = nativeMedia ? !a.paused : p!.getPlayerState() === 1;
      const ended = nativeMedia ? a.ended : p!.getPlayerState() === 0;
      const l = latest.current.loop;
      if (!nativeMedia) length(Math.round(p!.getDuration() * 1000));
      if (l && l.b > l.a && ((running && t >= l.b) || (ended && previous))) {
        const target = l.advance ? l.advance() : l.a;
        if (target === null) pause();
        seek(target ?? l.a, target !== null);
        if (target !== null && !running) {
          if (nativeMedia) void playDemo();
          else p?.playVideo();
        }
      } else if (running || previous || nativeMedia || p!.getPlayerState() === 2)
        sync(t);
      if (!capturing.current && previous && !running)
        latest.current.save(at.current);
      previous = running;
      play(running);
    }, 80);
    return () => clearInterval(h);
  }, [ready]);
  useEffect(() => {
    const flush = () => {
      if (!capturing.current) latest.current.save(at.current);
    };
    const onVisibility = () => {
      if (document.hidden) flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
  // Only round the Bilibili transport label. Lyrics and seeks use the raw clock.
  const displayTime = clock(bili ? Math.ceil(pos / 1000) * 1000 : pos);
  const lyricPos = pos + offset;
  const activeLine = ktv.active
    ? cueAt(lyricPos)
    : undefined;
  const previousLine =
    ktv.active && !trainingCaption
      ? lyrics.findLast((l) => l.a < (activeLine?.a ?? lyricPos))
      : navigation?.previous;
  const nextLine =
    ktv.active && !trainingCaption
      ? lyrics.find((l) => l.a > lyricPos)
      : navigation?.next;
  function jumpLine(l?: Line) {
    if (!l) return;
    stage.current?.focus({ preventScroll: true });
    cancelLoop();
    seek(Math.max(0, l.a - offset), playing);
  }
  const canLoop =
    !!trainingCaption || !!loop || !!(activeLine?.b && activeLine === line);
  function shortcuts(e: React.KeyboardEvent<HTMLDivElement>) {
    if (
      !ktv.active ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.nativeEvent.isComposing
    )
      return;
    ktv.wake();
    const key = e.key.toLowerCase();
    if (key === "escape") {
      e.stopPropagation();
      if (ktv.settings) ktv.setSettings(false);
      else ktv.exit();
      return;
    }
    if (
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLInputElement
    )
      return;
    if (key === "f") void ktv.fullscreen();
    else if (key === "k") toggleKana();
    else if (key === "c") toggleZh();
    else if (ready || biliState) {
      if (key === " ") {
        if (!e.repeat) toggle();
      } else if (key === "arrowleft") jumpLine(previousLine);
      else if (key === "arrowright") jumpLine(nextLine);
      else if (key === "r" && canLoop && !e.repeat) repeat();
      else return;
    } else return;
    e.preventDefault();
  }
  const url = v.url ? new URL(v.url) : null;
  if (url) url.searchParams.set("t", String(Math.floor(pos / 1000)));
  return (
    <>
      <div
        className={
          ktv.active
            ? "stage ktv " +
              (ktv.prefs.overlay ? "overlay " : "below ") +
              (ktv.idle ? "idle" : "")
            : "stage"
        }
        ref={stage}
        tabIndex={ktv.active ? -1 : undefined}
        onKeyDown={shortcuts}
        onPointerMove={ktv.active ? ktv.wake : undefined}
        onPointerDown={ktv.active ? ktv.wake : undefined}
        onFocus={ktv.active ? ktv.wake : undefined}
        onBlur={
          ktv.active
            ? (e) => {
                if (!e.relatedTarget && document.hasFocus())
                  requestAnimationFrame(() => {
                    if (
                      document.activeElement === document.body &&
                      stage.current?.classList.contains("ktv")
                    )
                      stage.current.focus({ preventScroll: true });
                  });
              }
            : undefined
        }
      >
        {ktv.active && (
          <KtvHeader
            mode={ktv}
            partnerAvailable={!!partner && partner.side !== "off"}
            lineNumber={activeLine ? lyrics.indexOf(activeLine) + 1 : 0}
            count={lyrics.length}
            {...{ title, kana, zh, toggleKana, toggleZh }}
          />
        )}
        <div className="screen art">
          {video ? (
            <video className="localVideo" playsInline ref={node => { audio.current = node; }} onClick={toggle} />
          ) : nativeMedia ? (
            <audio ref={audio} />
          ) : bili ? (
            <BiliPlayer
              locked={locked}
              loop={loop}
              onState={(state) => {
                biliEnded.current = state.ended;
                biliRate.current = state.rate ?? 1;
                setBiliState((prev) =>
                  prev &&
                  prev.directAudio === state.directAudio &&
                  prev.running === state.running &&
                  prev.rate === state.rate &&
                  prev.muted === state.muted &&
                  prev.blocked === state.blocked
                    ? prev
                    : state,
                );
                play(state.running);
              }}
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
          {locked && (
            <button
              className="biliGuard"
              onClick={toggle}
              aria-label={running ? "点击画面暂停" : "点击画面播放"}
            >
              {!running && (
                <span>
                  <Play fill="currentColor" />
                </span>
              )}
            </button>
          )}
          {((ktv.active && !showPartner) ||
            accompany === "hidden" ||
            partner?.side === "off") && <HideCompanion />}
          {showPartner && (
            <StageCompanion
              target={ktv.active ? stage.current ?? undefined : undefined}
              toggle={available ? toggle : undefined}
              feedback={feedbackEnabled ? feedback : undefined}
              line={line}
              lyrics={lyrics}
              duration={duration}
              position={lyricPos}
              playing={playing && responding === null}
              rate={
                (nativeMedia
                  ? audio.current?.playbackRate
                  : bili
                    ? biliRate.current
                    : api.current?.getPlaybackRate?.()) || 1
              }
            />
          )}
        </div>
        {trainingCaption ? (
          <div
            className={
              ktv.active
                ? "lyrics ktvLyrics guideCaption"
                : "lyrics playerCaptions guideCaption"
            }
          >
            {trainingCaption}
          </div>
        ) : ktv.active ? (
          <KtvLyrics
            lines={lyrics}
            {...{ pos: lyricPos, kana, zh, sweep, duration }}
            prefs={ktv.prefs}
            loopEnd={loop && !loop.advance ? loop.b + offset : undefined}
          />
        ) : (
          <PlayerCaptions
            {...{ line, lookup, kana, zh, duration, sweep }}
            pos={lyricPos}
            lyrics={lyrics}
            dual={!!navigation}
            looping={!!loop && !loop.advance}
            drill={loop?.advance ? navigation : undefined}
          />
        )}
        <div className="transport">
          {ktv.active && (!biliState || biliState.blocked) && biliStatus}
          {local && !ready && <label className="localRelink">重新关联媒体
            <input type="file" accept={video?"video/*":"audio/*"} onChange={async e => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (!mediaPattern.test(file.name) || videoFile(file.name) !== video || !file.size)
                return message("请选择相同类型的有效媒体文件。");
              try { await localFile(v.key, file); reload(n=>n+1); }
              catch { message("关联失败，请检查浏览器可用空间。"); }
            }} />
          </label>}
          {(ktv.active || nativeMedia) && msg && <small>{msg}</small>}
          {(ready || biliState) && (
            <>
              <div className="timeline">
                <small title={clock(pos, true)}>{displayTime}</small>
                <input
                  aria-label="播放进度"
                  aria-valuetext={displayTime+" / "+clock(duration)}
                  style={{"--played":Math.min(100,100*pos/(duration||1))+"%","--cues":cueMarks} as CSSProperties}
                  type="range"
                  min={0}
                  max={duration || 1}
                  step={10}
                  value={pos}
                  onChange={(e) => scrub(+e.target.value)}
                />
                <small title={clock(duration, true)}>
                  {clock(bili ? Math.round(duration / 1000) * 1000 : duration)}
                </small>
              </div>
            </>
          )}
          {(ready || biliState || !ktv.active) && (
            <div className="tools playbackButtons">
              {(ready || biliState) && (
                <>
                  {(ktv.active || navigation?.practice) && (
                    <button
                      title="上一句 (←)"
                      aria-label="上一句"
                      disabled={!previousLine}
                      onClick={() => navigate(previousLine)}
                    >
                      <SkipBack />
                    </button>
                  )}
                  <button
                    className="primary"
                    aria-label={running ? "暂停" : "播放"}
                    title="播放 / 暂停 (空格)"
                    onClick={toggle}
                  >
                    {running ? <Pause /> : <Play />}
                    <span className="playText">
                      {running ? "暂停" : "播放"}
                    </span>
                  </button>
                  {(ktv.active || navigation?.practice) && (
                    <button
                      title="下一句 (→)"
                      aria-label="下一句"
                      disabled={!nextLine}
                      onClick={() => navigate(nextLine)}
                    >
                      <SkipForward />
                    </button>
                  )}
                  <button
                    className="rewindButton"
                    aria-label="回退 3 秒"
                    title="回退 3 秒"
                    onClick={() =>
                      scrub(
                        Math.max(
                          0,
                          (sampleRange.current?.response?.position ?? pos) -
                            3000,
                        ),
                      )
                    }
                  >
                    <RotateCcw />
                    3s
                  </button>
                  <button
                    disabled={ktv.active && !canLoop}
                    title={trainingCaption ? "重练本句 (R)" : "单句循环 (R)"}
                    data-action="loop"
                    aria-label={trainingCaption ? "重练本句" : "循环"}
                    aria-pressed={!!loop && !loop.advance}
                    className={loop && !loop.advance ? "active" : ""}
                    onClick={repeat}
                  >
                    <Repeat2 />
                    <span className="playText">
                      {trainingCaption ? "重练" : "循环"}
                    </span>
                  </button>
                  {biliState && (
                    <>
                      {biliState.rate !== undefined && (
                        <>
                          <select
                            aria-label="倍速"
                            value={biliState.rate}
                            onChange={(e) =>
                              biliRef.current?.setRate(Number(e.target.value))
                            }
                          >
                            {[
                              ...new Set([
                                0.5,
                                0.75,
                                1,
                                1.25,
                                1.5,
                                2,
                                biliState.rate,
                              ]),
                            ]
                              .sort((a, b) => a - b)
                              .map((n) => (
                                <option key={n} value={n}>
                                  {n}×
                                </option>
                              ))}
                          </select>
                          <button
                            aria-label={biliState.muted ? "取消静音" : "静音"}
                            title={biliState.muted ? "取消静音" : "静音"}
                            onClick={() => biliRef.current?.mute()}
                          >
                            {biliState.muted ? <VolumeX /> : <Volume2 />}
                          </button>
                        </>
                      )}
                      <button
                        className={locked ? "active" : ""}
                        data-action="guard"
                        aria-pressed={locked}
                        disabled={biliState.blocked}
                        title={
                          locked
                            ? "关闭防误触，使用原生控件"
                            : "开启防误触，点击画面播放或暂停"
                        }
                        onClick={() => setGuard(!locked)}
                      >
                        {locked ? <Lock /> : <LockOpen />}防误触
                      </button>
                    </>
                  )}
                  {rates.length > 1 && (
                    <select
                      aria-label="倍速"
                      defaultValue={1}
                      onChange={(e) => {
                        if (nativeMedia) audio.current!.playbackRate = +e.target.value;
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
                </>
              )}
              {!ktv.active && (
                <div className="playerExtras">
                  {(settings || !nativeMedia) && (
                    <button
                      title="播放器设置"
                      aria-label="播放器设置"
                      aria-controls={optionsId}
                      aria-expanded={options}
                      className={options ? "active" : ""}
                      ref={trigger}
                      popoverTarget={optionsId}
                    >
                      <Settings2 />
                      {biliStatus && !biliState && <span>估算同步</span>}
                    </button>
                  )}
                  <Hint text="全屏播放 · KTV (F)">
                    <button aria-label="全屏播放" onClick={enterFullscreen}>
                      <Maximize />
                    </button>
                  </Hint>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      {!ktv.active && (
        <>
          {biliState?.blocked && (
            <small role="alert">自动播放受限，请点击视频内的播放键。</small>
          )}
          {!nativeMedia && msg && (
            <div className="row playerError" role="alert">
              <small>{msg}</small>
              <button
                onClick={() => {
                  setLoad(false);
                  message("");
                }}
              >
                重新加载
              </button>
            </div>
          )}
          {(settings || !nativeMedia) && (
            <div
              id={optionsId}
              className="playerOptions"
              role="region"
              aria-label="播放器设置"
              ref={panel}
              popover="auto"
              onBeforeToggle={(e) => {
                const open = e.newState === "open";
                if (open) positionPanel();
                setOptions(open);
              }}
              onToggle={(e) => {
                if (e.newState === "open") e.currentTarget.scrollTop = 0;
              }}
            >
              {partner && <StagePlacement partner={partner} />}
              {settings}
              {!nativeMedia && (
                <div className="videoInfo">
                  <div className="sourceInfo">
                    <strong>视频来源</strong>
                    <a
                      className="link"
                      target="_blank"
                      rel="noreferrer"
                      href={url!.href}
                    >
                      <ExternalLink />
                      打开原站 {displayTime}
                    </a>
                  </div>
                  {biliStatus}
                  {biliState && (
                    <small>
                      {locked
                        ? "防误触已开启，点击画面可播放或暂停。调整清晰度前请关闭防误触。"
                        : "可直接使用视频内的控件。"}
                      {biliState.rate === undefined &&
                        " 更新同步扩展可启用倍速和静音。"}
                    </small>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
