import { ChatEntry } from "../companion/CompanionChat";
import { FragmentPractice } from "./FragmentPractice";
import { useFragmentSelection } from "./useFragmentSelection";
import { fragmentTrack, type Span } from "../../domain/fragment";
import {
  ratingAdvice,
  replayAdvice,
  type Response as Advice,
} from "../companion/advice";
import type { Feedback } from "../companion/Feedback";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";
import { LoadingSkeleton } from "@/components/ui/skeleton";
import { SegmentedControl } from "../../components/Controls";
import { Modal } from "../../components/Modal";
import { bounds,lyricAtTime } from "../../domain/practice.ts";
import {allowsInterfaceMotion} from "../../browser/motion";
import "./practice.css";
import { GuideText, useTrainingGuide } from "./TrainingGuide";
import { TrainingSetup, TrainingPanel } from "./Training";
import {
  currentTarget,
  trainingWindow,
  type TrainingRound,
} from "../../domain/training";
import { LineRating } from "./LineRating";
import { Timeline } from "../editor/Timeline.tsx";
import { applyLyricLead } from "../../domain/lyrics/timeline.ts";

import { Furigana, cachedTokens } from "../reading/Furigana.tsx";
import { replaceLyrics } from "../../domain/lyrics/enhanced.ts";
import { LyricsTool, type LyricSeed } from "../lyrics/LyricsTool";
import {
  lazy,
  memo,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Scissors,
  ChevronLeft,
  SlidersHorizontal,
  Plus,
  Pencil,
  Mic2,
  Check,
  ListMusic,
  Repeat2,
  Crosshair,
} from "lucide-react";
import {
  clock,
  empty,
  states,
  source,
  grades,
  isRating,
  type Line,
  type Song,
  type Version,
} from "../../domain/model.ts";
import {
  startPreview,
  type Preview,
  type ListenKind,
} from "../reading/WordPreview";
import { Player, type Control } from "../player/player";
import type { SavedTerm } from "../../domain/types";
type Props = {
  training?: TrainingRound;
  changeTraining: (round?: TrainingRound) => void;
  backLabel: string;
  initialTerm?: SavedTerm;
  songs: Song[];
  reading: boolean;
  example: (v: Version, l: Line, from: Line, offset: number) => void;
  returnOffset?: number;
  returnToLine?: () => void;
  s: Song;
  v: Version;
  start: number;
  line: string;
  change: (s: Song) => Promise<boolean>;
  enter: (v: Version, l?: Line, reading?: boolean) => void;
  show: (m: string) => void;
  back: () => void;
  addPractice: (key: string, day: number, ms: number) => void;
  position: (key: string, t: number, entering?: boolean) => void;
};
const RecordingStudio = lazy(() => import("../recording/RecordingStudio"));
const Study = lazy(() =>
  import("../reading/StudyPanel").then((m) => ({ default: m.Study })),
);

export function Room({
  training,
  changeTraining,
  songs,
  reading,
  example,
  returnToLine,
  returnOffset,
  s,
  v,
  start,
  line,
  change,
  enter,
  show,
  back,
  backLabel,
  initialTerm,
  position,
  addPractice,
}: Props) {
  const ask = useConfirm();
  const [studio, setStudio] = useState(false);
  const [setup, setSetup] = useState(false);
  const [available, setAvailable] = useState(false);
  const [pass, setPass] = useState(0);
  const [inGap, setInGap] = useState(false);
  const [attempt, setAttempt] = useState(1);
  const [echo, setEcho] = useState<number | null>(null);
  function beginPass(n: number) {
    setInGap(false);
    setPass(n);
    setAttempt(n);
  }
  const target = training && currentTarget(training);
  const trainingLine = target && v.lines.find((l) => l.id === target.id);
  const complete =
    !!training &&
    (training.finished || training.answers.length === training.items.length);
  const attempted = useRef<TrainingRound | undefined>(undefined);

  const [targetTerm, setTargetTerm] = useState(initialTerm);
  const [managing, manage] = useState(false);
  const [seed, setSeed] = useState<LyricSeed>();
  const [study, learn] = useState(reading ? 1 : 0);
  const [at, tick] = useState(start),
    [selected, pick] = useState(line),
    [follow, setFollow] = useState(true),
    [loop, setLoop] = useState(false),
    [drill, setDrill] = useState<string[]>([]),
    [notice, notify] = useState(""),
    [kana, k] = useState(true),
    [zh, z] = useState(false);
  const [log, setLog] = useState(false),
    [error, warn] = useState("");
  const lookup = useRef<((offset: number) => void) | null>(null);
  const controller = useRef<Control | null>(null);
  const calibrate = study !== 2;
  const [readingLock, setReadingLock] = useState<"follow" | "word" | "manual">(
    "follow",
  );
  const [preview, setPreview] = useState<Preview>(null);
  const holdReadingAt = useRef<number | null>(null);
  const lead = v.lyricLeadMs ?? 0;
  const [calibrationStatus, reportCalibration] = useState("");
  const calibrationRevision = useRef(0);
  const offset = calibrate ? lead : 0;
  const lyricTime = at + offset;
  const mediaTime = (ms: number) => Math.max(0, ms - offset);
  const [undoLead, setUndoLead] = useState<{
    before: Line[];
    after: Line[];
    lead: number;
  }>();
  function adjust(value: number, lines = v.lines, message = "校准已保存") {
    const next = Math.min(5000, Math.max(-5000, value));
    if (next === lead && lines === v.lines) return;
    if (drilling) repeat(false);
    if (study === 1) {
      controller.current?.stopSample();
      // Moving the lyric clock across a boundary must not close the selected word.
      holdReadingAt.current = at;
      if (focus) pick(focus.id);
    }
    const revision = ++calibrationRevision.current;
    reportCalibration("保存中…");
    void change({
      ...s,
      versions: s.versions.map((x) =>
        x.key === v.key ? { ...x, lyricLeadMs: next, lines } : x,
      ),
    }).then((ok) => {
      if (revision === calibrationRevision.current)
        reportCalibration(ok ? message : "保存失败，请到「练习手帐」导出备份");
    });
  }
  async function writeLead() {
    try {
      const { lines, count, clipped } = applyLyricLead(
        v.lines,
        lead,
        controller.current?.duration() || 0,
      );
      if (
        clipped &&
        !(await ask(
          "校准超出视频范围",
          "继续应用",
          "部分打点超出视频范围，将截至视频起点或终点。继续应用到当前歌词？",
        ))
      )
        return;
      setUndoLead({ before: v.lines, after: lines, lead });
      adjust(0, lines, "已更新 " + count + " 句，校准已归零");
    } catch (e) {
      reportCalibration(e instanceof Error ? e.message : "无法应用校准。");
    }
  }
  const atTime=useMemo(()=>lyricAtTime(v.lines),[v.lines]);
  const current = atTime(lyricTime);
  const selectedLine=useMemo(()=>v.lines.find(l=>l.id===selected),[v.lines,selected]);
  const focus =
    training && !study
      ? trainingLine
      : selectedLine || current;
  const lyrics = useMemo(() => v.lines.filter((l) => l.jp.trim()), [v.lines]);
  const difficult = useMemo(
    () => lyrics.filter((l) => l.grade === grades[0]),
    [lyrics],
  );
  const rated = useMemo(() => lyrics.filter((l) => l.grade).length, [lyrics]);
  const duration = controller.current?.duration() || 0;
  const segment = useMemo(()=>focus && bounds(v.lines, focus, offset, duration),[v.lines,focus,offset,duration]);
  const guide = useTrainingGuide(
    !study && !complete ? training : undefined,
    trainingLine,
    pass,
    inGap,
    attempt,
    at,
    echo,
    offset,
    segment?.b,
  );
  const queue = useMemo(() => {
    if (!drill.length) return [];
    const ids = new Set(drill);
    return lyrics.filter((l) => ids.has(l.id));
  }, [lyrics, drill]);
  const drilling = drill.length > 0;
  const shownLines = drilling ? queue : v.lines;
  const step = useMemo(()=>queue.findIndex((l) => l.id === selected),[queue,selected]);
  const choices = drilling ? queue : lyrics;
  const cursor = useMemo(()=>drilling ? step : choices.findIndex((l) => l.id === focus?.id),[drilling,step,choices,focus]);
  const previous =
    cursor < 0 ? choices.findLast((l) => l.a < lyricTime) : choices[cursor - 1];
  const next =
    cursor < 0 ? choices.find((l) => l.a > lyricTime) : choices[cursor + 1];

  function repeat(enabled: boolean) {
    setLoop(enabled);
    setDrill([]);
    notify("");
  }
  function toggleRepeat(target = focus) {
    if (loop) {
      repeat(false);
      return true;
    }
    const range = target && bounds(v.lines, target, offset, duration);
    if (!target || !range) return false;
    pick(target.id);
    if (!controller.current?.startAt(range.a)) return false;
    repeat(true);
    return true;
  }
  function togglePlayerLoop() {
    if (!toggleRepeat())
      notify(
        !segment
          ? "请先选择有起止时间的歌词，或在编辑模式设置时间。"
          : "请先加载视频，B 站需连接播放器扩展。",
      );
  }
  function listen(a: number, b: number, kind: ListenKind = "word") {
    repeat(false);
    return startPreview(controller, a, b, kind, setPreview);
  }
  function stopTraining() {
    controller.current?.pause();
    repeat(false);
    setPass(0);
  }
  function playTraining() {
    if (!training || !trainingLine || complete) return;
    stopTraining();
    const clip = trainingWindow(
      v,
      trainingLine,
      controller.current?.duration() || 0,
      training.lead,
    );
    if (!clip)
      return notify("本句没有有效的起止时间，可跳过或在编辑模式检查。");
    const started = controller.current?.sample(clip.a, clip.b, true, {
      count: training.passes,
      pass: 1,
      gap: training.gap,
      allowPause: true,
      echo:
        training.style === "echo"
          ? { start: mediaTime(trainingLine.a), onTick: setEcho }
          : undefined,
      onPass: beginPass,
      onGap: () => setInGap(true),
    });
    if (started) beginPass(1);
    else notify("请先加载视频，B 站需连接同步扩展。");
  }
  function trainingMode(read: boolean) {
    stopTraining();
    if (trainingLine) {
      pick(trainingLine.id);
      controller.current?.jump(mediaTime(trainingLine.a), false);
    }
    setReadingLock(read ? "manual" : "follow");
    learn(read ? 1 : 0);
  }
  useEffect(() => {
    if (!training) {
      attempted.current = undefined;
      return;
    }
    if (study || complete || attempted.current === training) return;
    setAttempt(1);
    if (!available) {
      notify("加载视频后即可练唱，B 站需连接同步扩展。");
      return;
    }
    attempted.current = training;
    playTraining();
  }, [training, available, study, complete]);
  function startDrill() {
    const batch = difficult.filter((l) => bounds(v.lines, l, offset, duration));
    if (!batch.length) return notify("请先给困难句设置有效的起止时间。");
    if (!controller.current?.startAt(mediaTime(batch[0].a))) {
      notify("请先加载视频。B 站连练需要连接同步扩展。");
      return;
    }
    notify("");
    setLoop(false);
    pick(batch[0].id);
    setFollow(true);
    setDrill(batch.map((l) => l.id));
  }
  function advance() {
    if (next) {
      pick(next.id);
      return mediaTime(next.a);
    }
    setDrill([]);
    notify("本轮完成 · " + queue.length + " 句");
    return null;
  }
  function move(target: Line, playing: boolean) {
    if (study === 1) {
      controller.current?.stopSample();
      setReadingLock((mode) => (mode === "word" ? "follow" : mode));
    }
    pick(target.id);
    if (playing) controller.current?.startAt(mediaTime(target.a));
    else controller.current?.jump(mediaTime(target.a), false);
    if (!bounds(v.lines, target, offset, duration)) repeat(false);
  }
  useEffect(() => {
    if (drilling && (step < 0 || !segment)) repeat(false);
  }, [drilling, step, !!segment]);
  const list = useRef<HTMLDivElement>(null);
  const followFrame=useRef(0);
  useEffect(() => {
    if (!training) position(v.key, start, true);
  }, []);
  useEffect(() => {
    if (fragment || studio || (training && !study)) return;
    if (
      study === 1 &&
      (readingLock !== "follow" || holdReadingAt.current === at)
    )
      return;
    holdReadingAt.current = null;
    if (
      !loop &&
      !drilling &&
      current &&
      current.id !== selected &&
      (!focus ||
        lyricTime >= focus.a ||
        lyricTime < focus.a - 2000 ||
        (v.key !== "demo" && !v.key.startsWith("local:") && !v.key.startsWith("yt:")))
    )
      pick(current.id);
  }, [current?.id, loop, drilling, lyricTime, study, at, readingLock]);
  useEffect(() => {
    const parent = list.current,
      el = parent?.querySelector<HTMLElement>(".active");
    if (!parent || !el || !follow) return;
    const center = (animate=false) => {
      cancelAnimationFrame(followFrame.current);
      const row = el.getBoundingClientRect(),
        box = parent.getBoundingClientRect();
      const delta = row.top - box.top - (parent.clientHeight - row.height) / 2;
      const from=parent.scrollTop;
      const to=Math.max(0,Math.min(parent.scrollHeight-parent.clientHeight,from+delta));
      if(Math.abs(to-from)<=1)return;
      if(!animate||Math.abs(delta)>parent.clientHeight*.75||!allowsInterfaceMotion()){
        parent.scrollTop=to;
        return;
      }
      const start=performance.now();
      const frame=(now:number)=>{
        const t=Math.min(1,Math.max(0,(now-start)/170));
        parent.scrollTop=from+(to-from)*(1-(1-t)**3);
        if(t<1)followFrame.current=requestAnimationFrame(frame);
      };
      followFrame.current=requestAnimationFrame(frame);
    };
    center(true);
    let height=parent.clientHeight,rowHeight=el.offsetHeight;
    const observer = new ResizeObserver(()=>{
      if(height===parent.clientHeight&&rowHeight===el.offsetHeight)return;
      height=parent.clientHeight;rowHeight=el.offsetHeight;
      center();
    });
    observer.observe(parent);
    observer.observe(el);
    return () => {observer.disconnect();cancelAnimationFrame(followFrame.current);};
  }, [focus?.id, study, drilling, follow, kana, zh]);
  function browseList() {
    cancelAnimationFrame(followFrame.current);
    if (list.current && list.current.scrollHeight > list.current.clientHeight)
      setFollow(false);
  }
  useEffect(() => {
    if (log) {
      controller.current?.pause();
    }
  }, [log]);
  function close() {
    setLog(false);
    warn("");
  }
  function save(lines: Line[], l?: Line) {
    const version = { ...v, lines: lines.sort((x, y) => x.a - y.a) };
    let history = s.history;
    if (l) {
      const before = v.lines.find((x) => x.id === l.id);
      // Start a fresh history after a reset, including marks from older backups.
      if (!l.grade || !before?.grade) {
        history = history.filter(
          (e) => !(e.key === v.key && e.line === l.id && isRating(e)),
        );
      }
      if (l.grade) {
        history = [
          {
            date: l.date,
            key: v.key,
            line: l.id,
            title: l.grade,
            note: l.jp,
            ref: "",
          },
          ...history,
        ];
      }
    }
    return change({
      ...s,
      versions: s.versions.map((x) => (x === v ? version : x)),
      history,
    });
  }
  function jump(l: Line, play = true) {
    pick(l.id);
    controller.current?.jump(mediaTime(l.a), play);
    if (drilling || !bounds(v.lines, l, offset, duration)) repeat(false);
  }

  const [feedback, setFeedback] = useState<Feedback>();
  type FragmentSession = {
    line: Line;
    track: NonNullable<ReturnType<typeof fragmentTrack>>;
    initial: Span;
    previous: number;
    speed: number;
    running: boolean;
    rates: number[];
  };
  const [fragment, setFragment] = useState<FragmentSession>();
  function openFragment(line: Line, span?: Span) {
    const player = controller.current;
    if (!player || !available) {
      toast.error("请先加载视频，B 站需连接同步扩展。");
      return;
    }
    const track = fragmentTrack(
      v.lines,
      line,
      cachedTokens(line.jp) ?? [],
      offset,
      player.duration(),
    );
    if (!track) {
      toast.error("本句缺少有效时间，请先在编辑模式校准。");
      return;
    }
    const { rate, rates, running } = player.playback();
    const initial =
      span && Math.max(span.from, span.to) < track.chars.length
        ? span
        : { from: 0, to: track.chars.length - 1 };
    setFragment({
      line,
      track,
      initial,
      previous: player.read(),
      speed: rate,
      running: running && !preview,
      rates,
    });
    player.pause();
    request.current++;
    setFeedback(undefined);
  }
  function exitFragment() {
    if (!fragment) return;
    const player = controller.current;
    if (player) {
      player.pause();
      player.setSpeed(fragment.speed);
      if (fragment.running) player.startAt(fragment.previous);
      else player.jump(fragment.previous, false);
    }
    setFragment(undefined);
  }
  const selection = useFragmentSelection(shownLines, openFragment);
  const request = useRef(0);
  const replays = useRef({ id: "", count: 0 });
  useEffect(() => {
    request.current++;
    setFeedback(undefined);
    replays.current = { id: "", count: 0 };
  }, [study, v.key, studio, training, focus?.id]);
  function suggest(target: Line, advice: Advice) {
    const following =
      lyrics[lyrics.findIndex((row) => row.id === target.id) + 1];
    const dismiss = () => setFeedback(undefined);
    setFeedback({
      ...advice,
      split: advice.action === "read" ? () => openFragment(target) : undefined,
      at: target.a,
      dismiss,
      run: () => {
        dismiss();
        if (advice.action === "read") {
          controller.current?.pause();
          repeat(false);
          move(target, false);
          setReadingLock("manual");
          learn(1);
        } else if (advice.action === "next" && following) {
          repeat(false);
          move(following, true);
        } else if (advice.action === "repeat") replayLine(target);
      },
    });
  }
  async function rateLine(updated: Line) {
    const ticket = ++request.current;
    setFeedback(undefined);
    replays.current = { id: "", count: 0 };
    const advice = ratingAdvice(focus?.grade ?? "", updated.grade, !!next);
    const saved = await save(
      v.lines.map((l) => (l === focus ? updated : l)),
      updated,
    );
    if (
      saved &&
      ticket === request.current &&
      advice &&
      !drilling &&
      updated.jp.trim()
    )
      suggest(updated, advice);
  }
  function replayLine(target: Line) {
    // Reuse the current segment, including an active drill or single-line loop.
    if (!controller.current?.startAt(mediaTime(target.a))) {
      notify("请先加载视频，B 站需连接播放器扩展。");
      return;
    }
    pick(target.id);
    setFollow(true);
    notify("");
    request.current++;
    setFeedback(undefined);
    const count =
      replays.current.id === target.id ? replays.current.count + 1 : 1;
    replays.current = { id: target.id, count };
    if (count === 3 && !drilling && target.jp.trim())
      suggest(target, replayAdvice);
  }
  function submit(form: HTMLFormElement) {
    const data = new FormData(form),
      get = (n: string) => String(data.get(n) || "").trim();
    if (log) {
      const ref = get("ref"),
        note = get("note");
      if (!ref && !note) return warn("请填写心得或翻唱记录");
      change({
        ...s,
        history: [
          {
            date: Date.now(),
            key: v.key,
            line: "",
            title: ref ? "我的翻唱" : "练习心得",
            note,
            ref,
          },
          ...s.history,
        ],
      }).then((ok) => {
        if (ok) toast.success("练习记录已保存");
      });
      close();
      return;
    }
  }
  return (
    <>
      {studio && (
        <Suspense fallback={<div role="status">正在打开录音…</div>}>
          <RecordingStudio
            v={v}
            song={s.name}
            focus={focus}
            controller={controller}
            close={() => setStudio(false)}
          />
        </Suspense>
      )}
      {setup && (
        <TrainingSetup
          single
          rows={lyrics.map((l) => ({ s, v, l }))}
          duration={duration}
          close={() => setSetup(false)}
          start={(round) => {
            setSetup(false);
            stopTraining();
            changeTraining(round);
          }}
        />
      )}
      <div className="row roomTop">
        <button className="link" onClick={back}>
          <ChevronLeft />
          {backLabel}
        </button>
        <h2>{s.name}</h2>
        {managing && (
          <Modal
            className="songManager"
            icon={ListMusic}
            title="歌曲管理"
            closeLabel="关闭歌曲管理"
            close={() => manage(false)}
            dismissOutside
          >
            <strong>{s.name}</strong>
            <label>
              整曲状态
              <select
                aria-label="整曲状态"
                value={s.state}
                onChange={(e) => change({ ...s, state: e.target.value })}
              >
                {states.map((st) => (
                  <option key={st}>{st}</option>
                ))}
              </select>
            </label>
            <label>
              歌曲版本
              <select
                aria-label="歌曲版本"
                value={v.key}
                onChange={(e) => {
                  manage(false);
                  enter(s.versions.find((x) => x.key === e.target.value)!);
                }}
              >
                {s.versions.map((x) => (
                  <option value={x.key} key={x.key}>
                    {source(x.key)} · {x.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="pair">
              <button
                onClick={() => {
                  manage(false);
                  show("version");
                }}
              >
                <Plus />
                添加版本
              </button>
              <button
                onClick={() => {
                  manage(false);
                  show("edit");
                }}
              >
                <Pencil />
                编辑歌曲
              </button>
            </div>
            <button
              className="songJournal"
              onClick={() => {
                manage(false);
                setLog(true);
              }}
            >
              <Mic2 />
              心得 / 翻唱
            </button>
          </Modal>
        )}
        {training ? (
          <div className="trainingTop">
            {study === 1 ? (
              <button className="primary" onClick={() => trainingMode(false)}>
                <ChevronLeft />
                返回专项
              </button>
            ) : (
              <span>
                {v.label} · {training.daily ? "今日练习" : "难句专项"}
              </span>
            )}
          </div>
        ) : (
          <>
            <SegmentedControl
              label="练习模式"
              className="modeSwitch"
              options={["练歌模式", "学习模式", "编辑模式"]}
              index={study}
              onSelect={(i) => {
                if (i !== study) {
                  controller.current?.stopSample();
                  setReadingLock("follow");
                  repeat(false);
                }
                if (i === 2) controller.current?.pause();
                setSeed(undefined);
                learn(i);
              }}
            />
            {study === 0 && (
              <button
                className="openRecorder"
                aria-label="录音对照"
                title="录音与原唱对照"
                onClick={() => {
                  controller.current?.pause();
                  repeat(false);
                  setStudio(true);
                }}
              >
                <Mic2 />
                <span>录音对照</span>
              </button>
            )}
            <button className="manageSong" onClick={() => manage(true)}>
              <SlidersHorizontal />
              歌曲管理
            </button>
          </>
        )}
      </div>
      <div
        className={
          study === 2
            ? "practice editingTime"
            : study === 1
              ? "practice learningRoom"
              : "practice singingRoom"
        }
      >
        <section>
          <Player
            accompany={
              studio || study === 2
                ? "hidden"
                : study === 0 && !training
                  ? "sing"
                  : undefined
            }
            feedback={feedback}
            trainingCaption={guide && <GuideText guide={guide} caption />}
            settings={
              calibrate && (
                <>
                  <section className="syncAdjust">
                    <strong>
                      歌词校准 ·{" "}
                      {lead === 0
                        ? "跟随视频"
                        : (lead > 0 ? "提前 " : "延后 ") +
                          Math.abs(lead) +
                          " ms"}
                    </strong>
                    <div className="tools">
                      <button onClick={() => adjust(lead + 100)}>
                        提前 100 ms
                      </button>
                      <button onClick={() => adjust(lead - 100)}>
                        延后 100 ms
                      </button>
                      <button onClick={() => adjust(0)}>重置校准</button>
                    </div>
                    <input
                      aria-label="歌词提前毫秒"
                      type="range"
                      min="-5000"
                      max="5000"
                      step="50"
                      value={lead}
                      onChange={(e) => adjust(+e.target.value)}
                    />
                    <small>
                      视频 {clock(at, true)}　歌词{" "}
                      {clock(Math.max(0, lyricTime), true)}
                    </small>
                    <small>
                      歌词偏晚点提前，偏早点延后。调整自动保存，应用会改写本版本时间轴并将校准归零。
                    </small>
                    <div className="tools">
                      <button
                        className="primary"
                        disabled={!lead || !v.lines.some((l) => l.jp.trim())}
                        onClick={writeLead}
                      >
                        应用到当前歌词
                      </button>
                      {undoLead?.after === v.lines && (
                        <button
                          onClick={() => {
                            adjust(
                              undoLead.lead,
                              undoLead.before,
                              "已恢复原歌词时间和校准值",
                            );
                            setUndoLead(undefined);
                          }}
                        >
                          撤销应用
                        </button>
                      )}
                      <small role="status">{calibrationStatus}</small>
                    </div>
                  </section>

                  <div className="captionOptions">
                    <strong>字幕显示</strong>
                    <div
                      className="captionToggles"
                      role="group"
                      aria-label="字幕显示"
                    >
                      <button
                        aria-pressed={kana}
                        className={kana ? "active" : ""}
                        onClick={() => k(!kana)}
                      >
                        假名
                      </button>
                      <button
                        aria-pressed={zh}
                        className={zh ? "active" : ""}
                        onClick={() => z(!zh)}
                      >
                        中文
                      </button>
                    </div>
                  </div>
                  <details className="keyGuide">
                    <summary>快捷键</summary>
                    <div>
                      {[
                        ["空格", "播放 / 暂停"],
                        ["← →", "上一句 / 下一句"],
                        ["R", "单句循环"],
                        ["K", "假名"],
                        ["C", "中文"],
                        ["F", "全屏播放"],
                      ].map(([key, label]) => (
                        <span key={key}>
                          <kbd>{key}</kbd>
                          {label}
                        </span>
                      ))}
                    </div>
                  </details>
                </>
              )
            }
            offset={offset}
            title={s.name}
            toggleKana={() => k((x) => !x)}
            toggleZh={() => z((x) => !x)}
            cancelLoop={() => repeat(false)}
            lookup={
              study === 2 || (study && current === focus) ? lookup : undefined
            }
            v={v}
            start={start}
            line={current}
            kana={kana}
            zh={zh}
            controller={controller}
            onPractice={
              study === 0 && !studio && (!training || pass)
                ? addPractice
                : undefined
            }
            tick={tick}
            save={(t) => {
              if (!training && !studio && !fragment) position(v.key, t);
            }}
            onAvailable={setAvailable}
            navigation={
              study === 2
                ? undefined
                : training && !study
                  ? { practice: false, move: () => {} }
                  : { previous, next, move, practice: study === 0 }
            }
            loop={
              fragment
                ? undefined
                : drilling && segment
                  ? { ...segment, advance }
                  : loop
                    ? segment
                    : undefined
            }
            repeat={guide ? playTraining : togglePlayerLoop}
            onSampleEnd={() => {
              setPreview(null);
              setPass(0);
            }}
          />
          {study === 1 && lyrics.length > 1 && (
            <div className="lyricContext" aria-label="前后歌词">
              {lyrics
                .slice(Math.max(0, cursor - 1), Math.max(2, cursor + 2))
                .map((l) => (
                  <button
                    key={l.id}
                    aria-current={l === focus ? "true" : undefined}
                    onClick={() => {
                      controller.current?.stopSample();
                      repeat(false);
                      jump(l);
                    }}
                  >
                    <time>{clock(l.a)}</time>
                    <span lang="ja">{l.jp}</span>
                  </button>
                ))}
            </div>
          )}
        </section>
        {study === 2 ? (
          <Timeline
            seed={seed}
            lookup={lookup}
            playingLine={current}
            key={v.key}
            name={s.name}
            lines={v.lines}
            focus={focus}
            pos={at}
            controller={controller}
            stopLoop={() => repeat(false)}
            save={save}
          />
        ) : (
          <aside className="panel">
            {study ? (
              <Suspense fallback={<LoadingSkeleton />}>
                <Study
                  openFragment={training ? undefined : openFragment}
                  targetTerm={focus?.id === line ? targetTerm : undefined}
                  consumeTerm={() => setTargetTerm(undefined)}
                  saveAll={save}
                  key={v.key}
                  songs={songs}
                  songId={s.id}
                  enter={example}
                  returnToLine={returnToLine}
                  returnOffset={returnOffset}
                  duration={controller.current?.duration() || 0}
                  listen={listen}
                  preview={preview}
                  locked={readingLock !== "follow"}
                  setLock={(mode, target) => {
                    if (mode === "close") {
                      setReadingLock((old) =>
                        old === "word" ? "follow" : old,
                      );
                    } else if (mode === "follow") {
                      setReadingLock("follow");
                      pick(current?.id ?? selected);
                    } else {
                      if (target) pick(target.id);
                      setReadingLock((old) => (old === "manual" ? old : mode));
                    }
                  }}
                  loop={loop}
                  toggleLoop={toggleRepeat}
                  stopSample={() => controller.current?.stopSample()}
                  importLyrics={() => learn(0)}
                  lookup={lookup}
                  v={v}
                  focus={focus}
                  pause={() => controller.current?.pause()}
                  jump={(l) => {
                    controller.current?.stopSample();
                    repeat(false);
                    jump(l);
                  }}
                  change={(l) =>
                    save(v.lines.map((x) => (x.id === l.id ? l : x)))
                  }
                />
              </Suspense>
            ) : training ? (
              <TrainingPanel
                key={training.answers.length}
                round={training}
                guide={guide}
                line={trainingLine}
                pass={pass}
                notice={notice}
                play={playTraining}
                stop={stopTraining}
                study={() => trainingMode(true)}
                rate={(updated) =>
                  save(
                    v.lines.map((l) => (l === trainingLine ? updated : l)),
                    updated,
                  )
                }
                update={changeTraining}
                exit={() => {
                  stopTraining();
                  if (trainingLine) pick(trainingLine.id);
                  changeTraining();
                  if (training.fromJournal) back();
                }}
              />
            ) : (
              <>
                <div className="row practiceHeading">
                  <h3>
                    <ListMusic />
                    逐句练习
                    {lyrics.length > 0 && (
                      <small className="ratedCount">
                        已评 {rated} / {lyrics.length}
                      </small>
                    )}
                  </h3>
                  {!drilling && lyrics.length > 0 && (
                    <button
                      className="openTraining"
                      title="难句专项 · 跟唱与脱稿训练"
                      onClick={() => {
                        controller.current?.pause();
                        setSetup(true);
                      }}
                    >
                      难句专项
                    </button>
                  )}
                  {drilling ? (
                    <button
                      className="active"
                      aria-label="结束连练"
                      onClick={() => {
                        controller.current?.pause();
                        repeat(false);
                      }}
                    >
                      <Repeat2 />
                      结束连练 · {step + 1}/{queue.length}
                    </button>
                  ) : (
                    <button
                      aria-label="困难句连练"
                      disabled={!difficult.length}
                      title="将本句标为「还会卡」后按顺序练习"
                      onClick={startDrill}
                    >
                      <Repeat2 />
                      困难句连练 · {difficult.length}
                    </button>
                  )}
                </div>
                {notice && (
                  <small className="drillNotice" role="status">
                    {notice}
                  </small>
                )}
                <LyricsTool
                  onPlain={(data) => {
                    repeat(false);
                    controller.current?.pause();
                    setSeed(data);
                    learn(2);
                  }}
                  name={s.name}
                  lines={v.lines}
                  duration={controller.current?.duration() || 0}
                  jump={(t) => {
                    repeat(false);
                    pick("");
                    controller.current?.jump(t);
                  }}
                  save={(lines) => {
                    repeat(false);
                    return save(lines);
                  }}
                />
                {v.key !== "demo" &&
                  s.versions.some((x) => x !== v && x.lines.length > 0) && (
                    <details>
                      <summary>从其他版本复制歌词</summary>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          const form = new FormData(e.currentTarget),
                            src = s.versions.find(
                              (x) => x.key === form.get("from"),
                            )!;
                          const offset = Math.round(
                            Number(form.get("offset")) * 1000,
                          );
                          const copied = src.lines
                            .map((l) => ({
                              ...empty(l.a + offset),
                              b: l.b ? l.b + offset : 0,
                              jp: l.jp,
                              cues: l.cues,
                              ruby: l.ruby,
                              kana: l.kana,
                              zh: l.zh,
                              grammar: l.grammar,
                            }))
                            .filter((l) => l.a >= 0 && l.jp.trim());
                          const { merged, lost, previous } = replaceLyrics(
                            v.lines,
                            copied,
                          );
                          if (!copied.length)
                            return void toast.error("没有可以添加的时间点");
                          if (
                            await ask(
                              "覆盖当前歌词",
                              "确认覆盖",
                              "复制 " +
                                copied.length +
                                " 句，覆盖当前版本的 " +
                                previous +
                                " 句旧歌词？不复制来源版本的练习记录。" +
                                (lost
                                  ? "将移除 " + lost + " 句未匹配的个人记录。"
                                  : ""),
                            )
                          )
                            save(merged);
                        }}
                      >
                        <select name="from" aria-label="来源版本">
                          {s.versions
                            .filter((x) => x !== v && x.lines.length)
                            .map((x) => (
                              <option key={x.key} value={x.key}>
                                {source(x.key)} · {x.label}
                              </option>
                            ))}
                        </select>
                        <label>
                          时间偏移（秒，提前填负数）
                          <input
                            type="number"
                            name="offset"
                            defaultValue="0"
                            step=".001"
                            min="-86400"
                            max="86400"
                            required
                          />
                        </label>
                        <button>复制歌词</button>
                      </form>
                    </details>
                  )}
                {lyrics.length > 0 && (
                  <div className="followBar">
                    <small>
                      {drilling ? "本轮困难句" : loop ? "单句循环" : follow?"当前歌词":"手动浏览"}
                      　{cursor < 0 ? "—" : cursor + 1} / {choices.length}
                    </small>
                    <ChatEntry place="practice" lyric={focus?.jp} />
                    <button
                      className="link fragmentEntry"
                      title="拖选歌词或长按一个字开始拆练"
                      disabled={!focus?.jp.trim()}
                      onClick={() => focus && openFragment(focus)}
                    >
                      <Scissors />
                      拆练
                    </button>
                    <button
                      className="link"
                      aria-pressed={follow}
                      onClick={() => setFollow(!follow)}
                    >
                      {follow ? (
                        <>
                          <Check />
                          跟随播放
                        </>
                      ) : (
                        <>
                          <Crosshair />
                          恢复跟随
                        </>
                      )}
                    </button>
                  </div>
                )}
                <div
                  ref={list}
                  {...selection}
                  className="list"
                  role="group"
                  onClick={(e) => {
                    // Delegate to keep playback state out of the memoized rows.
                    const button = (
                      e.target as HTMLElement
                    ).closest<HTMLButtonElement>("button[data-row]");
                    if (!button) return;
                    const target = shownLines[Number(button.dataset.row)];
                    if (drilling) move(target, true);
                    else jump(target);
                  }}
                  aria-label={drilling ? "本轮困难句" : "练习歌词"}
                  onWheel={(e) => {
                    if (e.deltaY) browseList();
                  }}
                  onTouchMove={browseList}
                  onPointerDown={(e) => {
                    selection.onPointerDown(e);
                    if (e.target === e.currentTarget) browseList();
                  }}
                  onKeyDown={(e) => {
                    if (["PageDown", "PageUp", "Home", "End"].includes(e.key))
                      browseList();
                    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                    const row = (e.target as HTMLElement).closest("button");
                    const adjacent =
                      e.key === "ArrowUp"
                        ? row?.previousElementSibling
                        : row?.nextElementSibling;
                    if (adjacent instanceof HTMLButtonElement) {
                      e.preventDefault();
                      browseList();
                      adjacent.focus();
                    }
                  }}
                >
                  <PracticeRows
                    lines={shownLines}
                    focus={focus}
                    kana={kana}
                    zh={zh}
                  />
                  {!v.lines.length && (
                    <p className="hint">
                      查找或导入歌词即可开始练习。只有纯文本时，可在编辑模式生成
                      LRC。
                    </p>
                  )}
                </div>
                {!!v.lines.length && (
                  <LineRating
                    line={focus}
                    replay={replayLine}
                    rate={rateLine}
                  />
                )}
              </>
            )}
          </aside>
        )}
      </div>
      {fragment && (
        <FragmentPractice
          line={fragment.line}
          track={fragment.track}
          initial={fragment.initial}
          rates={fragment.rates}
          available={available}
          control={controller}
          close={exitFragment}
          rate={(grade) => {
            const original = v.lines.find(
              (item) => item.id === fragment.line.id,
            );
            if (!original) return Promise.resolve(false);
            if (original.grade === grade) return Promise.resolve(true);
            const updated = { ...original, grade, date: Date.now() };
            return save(
              v.lines.map((row) => (row === original ? updated : row)),
              updated,
            );
          }}
        />
      )}
      {log && (
        <Modal icon={Pencil} title="心得与翻唱" close={close}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(e.currentTarget);
            }}
          >
            <label>
              心得 / 调号 / 下次目标
              <textarea name="note" />
            </label>
            <label>
              翻唱文件名或私人链接（选填）
              <input name="ref" />
            </label>
            <span role="alert">{error}</span>
            <div className="modalActions">
              <button type="button" onClick={close}>
                取消
              </button>
              <button className="primary">
                <Check />
                保存记录
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

type RowDisplay = { kana: boolean; zh: boolean };
const PracticeRows = memo(function PracticeRows({
  lines,
  focus,
  kana,
  zh,
}: RowDisplay & { lines: Line[]; focus?: Line }) {
  return lines.map((line, index) => (
    <PracticeRow
      key={line.id}
      l={line}
      index={index}
      active={focus === line}
      kana={kana}
      zh={zh}
    />
  ));
});

const PracticeRow = memo(function PracticeRow({
  l,
  index,
  active,
  kana,
  zh,
}: RowDisplay & { l: Line; index: number; active: boolean }) {
  return (
    <button
      data-row={index}
      className={"song " + (active ? "active" : "")}
      aria-current={active ? "true" : undefined}
      data-difficult={l.grade === grades[0] || undefined}
    >
      <small>{clock(l.a)}</small>
      <span className="grow">
        <span className="lineJapanese" lang="ja">
          {kana && l.jp ? (
            <Furigana text={l.jp} manual={l.kana} ruby={l.ruby} />
          ) : (
            l.jp || l.note || "时间点"
          )}
        </span>
        {zh && l.zh && <span className="lineTranslation">{l.zh}</span>}
      </span>
      {l.grade && (
        <small className="lineMark" data-level={grades.indexOf(l.grade)}>
          {l.grade}
        </small>
      )}
    </button>
  );
});
