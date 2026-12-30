import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  ChevronLeft,
  EyeOff,
  Eye,
  Hand,
  Volume2,
  Square,
  AudioLines,
} from "lucide-react";
import { useTokens } from "../reading/Furigana";
import type { Line } from "../../domain/types";
import type { fragmentTrack, Interval, Span } from "../../domain/fragment";
import { pronunciation, tapResult } from "../../domain/pronunciation";
import type { Control } from "../player/player";
import "./pronunciation.css";

type Props = {
  line: Line;
  track: NonNullable<ReturnType<typeof fragmentTrack>>;
  span: Span;
  custom?: Interval;
  control: RefObject<Control | null>;
  rates: number[];
  speed: number;
  setSpeed: (value: number) => void;
  available: boolean;
  back: () => void;
};
type Plan = NonNullable<ReturnType<typeof pronunciation>>;
const prep = 600;
const guidance = "点一个假名，听它在原唱里的发音。";
export function PronunciationPractice({
  line,
  track,
  span,
  custom,
  back,
  ...player
}: Props) {
  const { tokens, failed } = useTokens(line.jp);
  const plan = useMemo(
    () => pronunciation(line, tokens ?? [], track, span, custom),
    [line, tokens, track, span, custom],
  );
  const loading = !tokens && !failed;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="voicePractice">
      <div className="voiceHeader">
        <button
          className="link"
          ref={button}
          onClick={() => {
            player.control.current?.stopSample();
            back();
          }}
        >
          <ChevronLeft />
          返回拆练
        </button>
        {!loading && !!plan?.beats.length && (
          <span>
            {plan.beats.length} 拍 · {plan.estimated ? "时间估算" : "按打点"}
          </span>
        )}
      </div>
      {loading ? (
        <p role="status">正在整理假名…</p>
      ) : !plan || !plan.beats.length ? (
        <p role="status">
          选段没有可练的假名或有效时间。请改选日语歌词，或在编辑模式补充读音和打点。
        </p>
      ) : (
        <Trainer plan={plan} {...player} />
      )}
    </div>
  );
}

function Trainer({
  plan,
  control,
  rates,
  speed,
  setSpeed,
  available,
}: Pick<Props, "control" | "rates" | "speed" | "setSpeed" | "available"> & {
  plan: Plan;
}) {
  const { beats } = plan;
  const [masked, mask] = useState(false);
  const [mode, change] = useState<"ready" | "listen" | "tap" | "result">(
    "ready",
  );
  const [focus, pick] = useState(0);
  const [countdown, count] = useState(0);
  const [warning, warn] = useState("");
  const [hits, record] = useState<(number | null)[]>([]);
  const [extra, miss] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const pad = useRef<HTMLButtonElement>(null);
  const frame = useRef(0);
  const origin = useRef(0);
  const taps = useRef<(number | null)[]>([]);
  const targets = useMemo(
    () => beats.map((u) => (u.a - beats[0].a) / speed),
    [beats, speed],
  );
  const isTap = mode === "tap",
    listening = mode === "listen";
  const active = beats[focus];
  const right = hits.filter((v): v is number => v !== null);
  const difference = right.length
    ? Math.round(right.reduce((n, v) => n + v, 0) / right.length)
    : 0;
  const meanError = right.length
    ? Math.round(right.reduce((n, v) => n + Math.abs(v), 0) / right.length)
    : 0;
  function stop() {
    cancelAnimationFrame(frame.current);
    control.current?.stopSample();
    change("ready");
    count(0);
    warn("");
  }
  useEffect(() => {
    function hidden() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hidden);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      cancelAnimationFrame(frame.current);
    };
  }, [control]);
  useEffect(() => {
    if (!available) stop();
  }, [available]);
  useEffect(() => {
    const area = strip.current,
      button = area?.children[focus] as HTMLElement | undefined;
    if (!area || !button) return;
    const top = button.offsetTop;
    if (
      top < area.scrollTop ||
      top + button.offsetHeight > area.scrollTop + area.clientHeight
    )
      area.scrollTop = top - area.clientHeight / 2;
  }, [focus]);
  function listen(index?: number) {
    stop();
    const player = control.current;
    if (!available || !player) return;
    const selected = index === undefined ? plan : beats[index];
    player.setSpeed(speed);
    pick(index ?? 0);
    const ok = player.sample(selected.a, selected.b, true, {
      count: 1,
      pass: 1,
      onPass: () => {},
      onComplete: () => {
        cancelAnimationFrame(frame.current);
        change("ready");
      },
    });
    if (!ok) {
      warn("无法试听，请检查视频或同步连接。");
      return;
    }
    change("listen");
    if (index === undefined) {
      const tick = () => {
        const now = player.read();
        const i = beats.findLastIndex((u) => u.a <= now);
        if (i >= 0) pick(i);
        frame.current = requestAnimationFrame(tick);
      };
      frame.current = requestAnimationFrame(tick);
    }
  }
  function begin() {
    stop();
    taps.current = targets.map(() => null);
    record(taps.current);
    miss(0);
    pick(0);
    count(3);
    change("tap");
    origin.current = performance.now() + 3 * prep;
    const end = Math.max(
      (beats.at(-1)!.b - beats[0].a) / speed,
      targets.at(-1)! + 200,
    );
    const tick = () => {
      const elapsed = performance.now() - origin.current;
      if (elapsed >= end) {
        change("result");
        return;
      }
      count(Math.max(0, Math.ceil(-elapsed / prep)));
      if (elapsed >= 0)
        pick(
          Math.max(
            0,
            targets.findLastIndex((t) => t <= elapsed),
          ),
        );
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }
  function tap() {
    const time = performance.now() - origin.current;
    if (time < -180) return;
    const next = tapResult(targets, taps.current, time);
    if (next === taps.current) {
      miss((n) => n + 1);
      return;
    }
    taps.current = next;
    record(next);
  }
  useEffect(() => {
    if (!isTap) return;
    pad.current?.focus({ preventScroll: true });
    function key(e: KeyboardEvent) {
      if (e.code !== "Space" || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) tap();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [isTap, targets]);
  return (
    <>
      <div className="voiceOriginal" lang="ja">
        {plan.text}
      </div>
      {(plan.expanded || plan.missing) && (
        <small className="voiceNote">
          {plan.expanded && "已补齐整组读音。"}
          {plan.missing && "未识别读音的文字不计拍。"}
        </small>
      )}
      <div className="voiceTools">
        <strong>
          <AudioLines />
          假名节奏
        </strong>
        <button
          className="link"
          aria-pressed={masked}
          onClick={() => mask(!masked)}
        >
          {masked ? <Eye /> : <EyeOff />}
          {masked ? "显示假名" : "遮住假名"}
        </button>
      </div>
      <div
        className="voiceStrip"
        role="group"
        aria-label="分拍试听"
        ref={strip}
      >
        {beats.map((unit, i) => {
          const hit = hits[i];
          const status =
            mode === "result" || isTap
              ? hit != null
                ? "hit"
                : mode === "result"
                  ? "miss"
                  : undefined
              : undefined;
          return (
            <button
              key={i}
              disabled={isTap || !available}
              aria-current={i === focus && !countdown ? "step" : undefined}
              data-status={status}
              data-tip={!!unit.hint && !masked && mode === "ready"}
              aria-label={
                "试听第 " + (i + 1) + " 拍" + (masked ? "" : " " + unit.kana)
              }
              onClick={() => listen(i)}
            >
              <span lang="ja">{masked ? "•" : unit.kana}</span>
              <small>
                {status === "miss"
                  ? "漏拍"
                  : status === "hit"
                    ? (hit! > 0 ? "+" : "") + hit + "ms"
                    : String(i + 1).padStart(2, "0")}
              </small>
            </button>
          );
        })}
      </div>
      <div className="voiceRail" aria-hidden="true">
        {beats.map((u, i) => (
          <span
            key={i}
            style={{ flexGrow: u.b - u.a }}
            data-active={i === focus && !countdown}
          />
        ))}
      </div>
      {mode === "result" ? (
        <div className="voiceResult" role="status">
          <strong>
            跟上 {right.length} / {beats.length} 拍
          </strong>
          <p>
            {right.length
              ? "命中拍平均偏差 " +
                meanError +
                " ms" +
                (right.length * 2 < beats.length
                  ? "，先放慢速度跟上每一拍。"
                  : Math.abs(difference) < 35 && meanError > 70
                    ? "，有快有慢，试着放慢速度。"
                    : Math.abs(difference) < 35
                      ? "，整体节奏接近目标。"
                      : difference < 0
                        ? "，试着稍晚一点落拍。"
                        : "，试着提前一点准备。")
              : "先听一遍原唱，再跟着亮起的假名点按。"}
            {extra > 0 && " 另有 " + extra + " 次未匹配。"}
          </p>
        </div>
      ) : isTap ? (
        <button
          className="voicePad"
          ref={pad}
          onPointerDown={(e) => {
            if (e.isPrimary && e.button === 0) tap();
          }}
          onClick={(e) => {
            if (e.detail === 0) tap();
          }}
        >
          <strong>
            {countdown
              ? "预备 · " + countdown
              : "打拍 · " + right.length + " / " + beats.length}
          </strong>
          <span>按空格或点这里，每拍一次</span>
        </button>
      ) : (
        <div className="voiceAdvice">
          <strong>
            {masked ? "第 " + (focus + 1) + " 拍" : active.kana} ·{" "}
            {Math.round((active.b - active.a) / speed)} ms
          </strong>
          <p>
            {masked
              ? "看原文回想读音，再点选方格听原唱。"
              : (active.hint ?? guidance)}
          </p>
        </div>
      )}
      <div className="voiceTempo" role="group" aria-label="跟读速度">
        <span>练习速度</span>
        {[0.5, 0.75, 1].map((x) => (
          <button
            key={x}
            disabled={isTap || (x !== 1 && !rates.includes(x))}
            aria-pressed={speed === x}
            onClick={() => {
              stop();
              setSpeed(x);
            }}
          >
            {x}×
          </button>
        ))}
      </div>
      <div className="voiceButtons">
        {listening || isTap ? (
          <button className="primary" onClick={stop}>
            <Square />
            停止训练
          </button>
        ) : (
          <>
            <button onClick={() => listen()} disabled={!available}>
              <Volume2 />
              原唱跟读
            </button>
            <button className="primary" onClick={begin} disabled={!available}>
              <Hand />
              {mode === "result" ? "再练一轮" : "跟拍练习"}
            </button>
          </>
        )}
      </div>
      <p className="voiceNote">
        {warning ||
          (!available
            ? "播放器连接已断开，请退出后重试。"
            : "跟拍时静音，按歌词时间练习。只比较按拍时间，不录音。")}
      </p>
    </>
  );
}
