import { PronunciationPractice } from "./PronunciationPractice";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  AudioLines,
  Scissors,
  Play,
  Square,
  Repeat,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Modal } from "../../components/Modal";
import { grades, type Line } from "../../domain/model";
import { stamp } from "../../domain/lyrics/timeline";
import {
  fragmentRange,
  nudge,
  type Span,
  type Interval,
  type fragmentTrack,
} from "../../domain/fragment";
import { RoundFeedback } from "../companion/Feedback";
import type { Control } from "../player/player";
import "./fragment.css";

type Props = {
  line: Line;
  track: NonNullable<ReturnType<typeof fragmentTrack>>;
  initial: Span;
  control: RefObject<Control | null>;
  rates: number[];
  available: boolean;
  close: () => void;
  rate: (grade: string) => Promise<boolean>;
};
const steps = ["听片段", "跟唱", "独立唱", "原句复唱"];
const instructions = [
  "听清读音和节奏，再跟着唱。",
  "跟原唱一起唱选中的部分。",
  "原唱静音，按原速自己唱一遍。",
  "从句首开始，把选段唱进整句。",
];
export function FragmentPractice({
  line,
  track,
  initial,
  control,
  rates,
  available,
  close,
  rate,
}: Props) {
  const { chars, whole } = track;
  const [voice, setVoice] = useState(false);
  const [span, select] = useState(initial);
  const [custom, adjust] = useState<Interval>();
  const [stage, setStage] = useState(0);
  const [speed, setSpeed] = useState(rates.includes(0.75) ? 0.75 : 1);
  const [loop, repeat] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [error, warn] = useState("");
  const [saving, setSaving] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const touch = useRef(false);
  const anchor = useRef<number | null>(null);
  const [first, setFirst] = useState<number | null>(null);
  const start = Math.min(span.from, span.to),
    end = Math.max(span.from, span.to);
  const base = fragmentRange(track, span);
  const range = custom ?? base;
  const clip = stage === 3 ? whole : range;
  const ms = (clip.b - clip.a) / (stage === 0 ? speed : 1);
  const selected = chars.slice(start, end + 1).join("");
  const valid = clip.b > clip.a && (stage === 3 || !!selected.trim());
  function stop() {
    window.clearTimeout(timer.current);
    control.current?.stopSample();
    setPlaying(false);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!available) stop();
  }, [available]);
  function reset() {
    stop();
    setStage(0);
    adjust(undefined);
    warn("");
    setFirst(null);
  }
  function play() {
    if (playing) {
      stop();
      return;
    }
    const player = control.current;
    if (!player || !available || !valid) return;
    setFirst(null);
    warn("");
    setPlaying(true);
    function complete() {
      setPlaying(false);
      setStage(stage + 1);
    }
    if (stage === 2) {
      timer.current = window.setTimeout(complete, ms);
      return;
    }
    player.setSpeed(stage === 0 ? speed : 1);
    const ok = player.sample(clip.a, clip.b, true, {
      pass: 1,
      count: loop && stage < 2 ? Infinity : 1,
      gap: 400,
      onPass: () => {},
      onComplete: complete,
    });
    if (!ok) {
      setPlaying(false);
      warn("无法播放，请检查视频和同步连接。");
    }
  }
  function exit() {
    if (saving) return;
    stop();
    close();
  }
  async function grade(value: string) {
    if (saving) return;
    setSaving(true);
    try {
      if (await rate(value)) close();
      else warn("自评未保存，请重试。");
    } finally {
      setSaving(false);
    }
  }
  function move(index: number) {
    const from = anchor.current;
    if (from === null) return;
    select({ from, to: index });
  }
  const modal = {
    className: "fragmentModal",
    close: exit,
    closeLabel: "退出拆练",
    dismissOutside: true,
  };
  if (voice)
    return (
      <Modal {...modal} title="发音与节奏" icon={AudioLines} section={1}>
        <PronunciationPractice
          line={line}
          track={track}
          span={span}
          custom={custom}
          control={control}
          speed={speed}
          setSpeed={setSpeed}
          rates={rates}
          available={available}
          back={() => setVoice(false)}
        />
      </Modal>
    );
  return (
    <Modal {...modal} title="难句拆练" icon={Scissors} section={0}>
      <div className="fragmentBody">
        <div className="fragmentInstruction">
          <span>
            {first === null ? "拖选歌词，或依次点选首尾" : "再点一个字选到这里"}
          </span>
          <button
            className="link"
            disabled={saving}
            onClick={() => {
              reset();
              select({ from: 0, to: chars.length - 1 });
            }}
          >
            选整句
          </button>
        </div>
        <div
          className="fragmentText"
          lang="ja"
          aria-label="选择练习片段"
          onPointerMove={(e) => {
            if (anchor.current === null) return;
            const node = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest<HTMLElement>("[data-char]");
            if (node && e.currentTarget.contains(node))
              move(Number(node.dataset.char));
          }}
          onPointerCancel={() => {
            anchor.current = null;
          }}
          onPointerUp={(e) => {
            const from = anchor.current;
            if (from === null) return;
            const node = document
              .elementFromPoint(e.clientX, e.clientY)
              ?.closest<HTMLElement>("[data-char]");
            const to =
              node && e.currentTarget.contains(node)
                ? Number(node.dataset.char)
                : span.to;
            if (from === to && first !== null) {
              select({ from: first, to });
              setFirst(null);
            } else {
              move(to);
              setFirst(from === to ? from : null);
            }
            anchor.current = null;
          }}
        >
          {chars.map((char, i) => (
            <button
              key={i}
              disabled={saving}
              data-char={i}
              data-start={i === start}
              data-end={i === end}
              aria-pressed={i >= start && i <= end}
              onPointerDown={(e) => {
                if (!e.isPrimary || e.button !== 0) return;
                // Defer touch selection until a tap completes so scrolling preserves the first endpoint.
                touch.current = e.pointerType === "touch";
                if (touch.current) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                stop();
                adjust(undefined);
                setStage(0);
                warn("");
                anchor.current = i;
                select({ from: i, to: i });
              }}
              onClick={(e) => {
                if (e.detail === 0 || touch.current) {
                  reset();
                  select({ from: first ?? i, to: i });
                  if (first === null) setFirst(i);
                }
              }}
            >
              {char}
            </button>
          ))}
        </div>
        {line.zh && <p className="fragmentTranslation">{line.zh}</p>}
        <div className="fragmentMeta">
          <button
            className="link voiceLaunch"
            disabled={saving || !selected.trim()}
            onClick={() => {
              stop();
              setFirst(null);
              setVoice(true);
            }}
          >
            <AudioLines />
            发音与节奏
          </button>
          <span>
            {custom
              ? "已微调 · 仅本次"
              : base.estimated
                ? "估算时间 · 可微调"
                : "按原时间轴"}
          </span>
          {custom && (
            <button className="link" disabled={saving} onClick={reset}>
              <RotateCcw />
              撤销微调
            </button>
          )}
        </div>
        <div className="fragmentEdges">
          {(["a", "b"] as const).map((field) => {
            const title = field === "a" ? "起点" : "终点";
            return (
              <div key={field}>
                {[-50, 50].map((delta) => {
                  const next = nudge(range, field, delta, whole);
                  return (
                    <button
                      key={delta}
                      aria-label={
                        title + (delta < 0 ? "提前" : "延后") + " 50 毫秒"
                      }
                      title={title + (delta < 0 ? " −" : " +") + "50 ms"}
                      disabled={saving || next[field] === range[field]}
                      onClick={() => {
                        stop();
                        setFirst(null);
                        setStage(0);
                        adjust(next);
                      }}
                    >
                      {delta < 0 ? <Minus /> : <Plus />}
                    </button>
                  );
                })}
                <span>
                  {title}
                  <time>{stamp(range[field])}</time>
                </span>
              </div>
            );
          })}
        </div>
        <div className="fragmentSteps" role="group" aria-label="拆练步骤">
          {steps.map((name, i) => (
            <button
              key={name}
              disabled={saving}
              aria-pressed={stage === i}
              data-done={stage > i}
              onClick={() => {
                stop();
                setFirst(null);
                setStage(i);
                warn("");
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {stage === 4 ? (
          <div className="fragmentResult">
            <strong>这句唱得怎么样？</strong>
            <div className="ratingChoices">
              {grades.map((g) => (
                <button disabled={saving} key={g} onClick={() => grade(g)}>
                  {g}
                </button>
              ))}
            </div>
            <button className="link" disabled={saving} onClick={exit}>
              跳过自评，返回原位置
            </button>
          </div>
        ) : (
          <>
            <div className="fragmentOptions">
              {stage === 0 ? (
                <div role="group" aria-label="片段倍速">
                  {[0.5, 0.75, 1].map((r) => (
                    <button
                      key={r}
                      aria-pressed={speed === r}
                      disabled={r !== 1 && !rates.includes(r)}
                      onClick={() => {
                        stop();
                        setSpeed(r);
                      }}
                    >
                      {r}×
                    </button>
                  ))}
                </div>
              ) : (
                <span>
                  {stage === 2 ? "无伴奏" : "原速"} · {(ms / 1000).toFixed(2)}{" "}
                  秒
                </span>
              )}
              {stage < 2 && (
                <button
                  aria-pressed={loop}
                  onClick={() => {
                    stop();
                    repeat(!loop);
                  }}
                >
                  <Repeat />
                  循环片段
                </button>
              )}
            </div>
            <button
              className="primary fragmentPlay"
              disabled={!available || !valid}
              onClick={play}
            >
              {playing ? (
                <>
                  <Square />
                  停止拆练播放
                </>
              ) : (
                <>
                  <Play />
                  {
                    ["播放片段", "开始跟唱", "开始独立唱", "播放原句复唱"][
                      stage
                    ]
                  }
                </>
              )}
              {playing && (!loop || stage >= 2) && (
                <span key={stage} style={{ animationDuration: ms + "ms" }} />
              )}
            </button>
            <p className="fragmentTip" role="status">
              {!available
                ? "请先加载视频，B 站需连接同步扩展。"
                : !valid
                  ? "选段没有有效时长，请扩大范围或微调。"
                  : playing && stage === 2
                    ? "轮到你唱了，结束后可复唱原句。"
                    : loop && stage < 2
                      ? "每遍间隔 0.4 秒，点停止后可换步骤。"
                      : instructions[stage]}
            </p>
            {stage === 3 && !playing && (
              <RoundFeedback>
                把刚才练过的片段放回原句，一起唱吧。
              </RoundFeedback>
            )}
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
