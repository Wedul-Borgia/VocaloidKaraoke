import { ktvSegments } from "../../domain/lyrics/timeline";
import { blocks } from "../../domain/reading/ruby";
import { readTokens } from "../reading/Furigana";
import {
  useMemo,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  ChevronLeft,
  SlidersHorizontal,
  Maximize,
  Minimize,
  AudioLines,
  Repeat2,
} from "lucide-react";
import { Furigana } from "../reading/Furigana.tsx";
import { type Line } from "../../domain/model.ts";
import {
  CaptionText,
  useCaptionReveal,
  useCaptionTransition,
} from "./CaptionReveal";
import "./ktv.css";

const palette = ["#ff799c", "#39e5cf", "#ffcf63", "#b59aff"];
const fonts = ["inherit", '"Yu Mincho", "Songti SC", serif', '"Yu Gothic", "Microsoft YaHei", sans-serif'];
const defaults = { partner: false, font: 0, lift: 0, cue: 5, hide: 3, size: 100, outline: 2, color: palette[0], overlay: true };
const prefKey = "uta.ktv.v1";
function preferences() {
  try {
    const p = JSON.parse(localStorage.getItem(prefKey) ?? "null");
    if (
      p &&
      Number.isInteger(p.size) &&
      p.size >= 65 &&
      p.size <= 150 &&
      Number.isInteger(p.outline) &&
      p.outline >= 0 &&
      p.outline <= 4 &&
      palette.includes(p.color) &&
      typeof p.overlay === "boolean"
    )
      return { ...defaults, ...p,
        partner: p.partner === true,
        font: [0,1,2].includes(p.font) ? p.font : 0,
        lift: [0,5,10,15,20].includes(p.lift) ? p.lift : 0,
        cue: [0,3,5,10].includes(p.cue) ? p.cue : 5,
        hide: [0,3,5,8].includes(p.hide) ? p.hide : 3,
      } as typeof defaults;
  } catch {}
  return defaults;
}

export function useKtv(
  stage: RefObject<HTMLDivElement | null>,
  playing: boolean,
) {
  const [active, setActive] = useState(false),
    [full, setFull] = useState(false),
    [settings, setSettings] = useState(false),
    [idle, setIdle] = useState(false);
  const [prefs, setPrefs] = useState(preferences);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const origin = useRef<HTMLElement | null>(null);
  const [notice, say] = useState("");
  function wake() {
    clearTimeout(timer.current);
    setIdle(false);
    if (playing && !settings && prefs.hide)
      timer.current = setTimeout(() => setIdle(true), prefs.hide * 1000);
  }
  useEffect(() => {
    if (!active) return;
    wake();
    return () => clearTimeout(timer.current);
  }, [active, playing, settings, prefs.hide]);
  useEffect(() => {
    if (!active) return;
    const el = stage.current!;
    el.focus({ preventScroll: true });
    // Keep Tab inside the stage without moving or reloading an embedded player.
    const hidden: HTMLElement[] = [];
    for (
      let node: HTMLElement | null = el;
      node && node !== document.body;
      node = node.parentElement
    ) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (
          sibling !== node &&
          !sibling.classList.contains("partnerHost") &&
          sibling instanceof HTMLElement &&
          !sibling.inert
        ) {
          sibling.inert = true;
          hidden.push(sibling);
        }
      }
    }
    return () => {
      hidden.forEach((el) => (el.inert = false));
      origin.current?.focus({ preventScroll: true });
    };
  }, [active]);
  useEffect(() => {
    function changed(event: Event) {
      if (event.target !== stage.current) return;
      if (document.fullscreenElement === stage.current) setFull(true);
      else reset();
    }
    document.addEventListener("fullscreenchange", changed);
    return () => document.removeEventListener("fullscreenchange", changed);
  }, []);
  function enter() {
    origin.current = document.activeElement as HTMLElement;
    setActive(true);
    void fullscreen();
  }
  function reset() {
    setActive(false);
    setSettings(false);
    setFull(false);
    say("");
  }
  function exit() {
    if (document.fullscreenElement === stage.current) {
      void document.exitFullscreen().catch(() => say("请按 Esc 退出全屏。"));
    } else reset();
  }
  async function fullscreen() {
    if (document.fullscreenElement === stage.current) return exit();
    try {
      await stage.current!.requestFullscreen();
      say("");
    } catch {
      say("浏览器未允许全屏，已保留沉浸视图。");
    }
  }
  function update(p: Partial<typeof defaults>) {
    const next = { ...prefs, ...p };
    setPrefs(next);
    try {
      localStorage.setItem(prefKey, JSON.stringify(next));
    } catch {}
  }
  return {
    active,
    full,
    settings,
    setSettings: (open: boolean) => {
      setSettings(open);
      if (!open)
        stage.current
          ?.querySelector<HTMLButtonElement>(".ktvSettingsTrigger")
          ?.focus({ preventScroll: true });
    },
    idle,
    wake,
    prefs,
    enter,
    exit,
    fullscreen,
    update,
    notice,
  };
}

export function KtvHeader({
  partnerAvailable,
  mode,
  lineNumber,
  count,
  title,
  kana,
  zh,
  toggleKana,
  toggleZh,
}: {
  partnerAvailable: boolean;
  mode: ReturnType<typeof useKtv>;
  lineNumber: number;
  count: number;
  title: string;
  kana: boolean;
  zh: boolean;
  toggleKana: () => void;
  toggleZh: () => void;
}) {
  const { prefs, update } = mode;
  const settings = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mode.settings) return;
    settings.current
      ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
      ?.focus({ preventScroll: true });
  }, [mode.settings]);
  return (
    <>
      <div className="ktvHead">
        <button
          onClick={mode.exit}
          aria-label="退出 KTV"
          title="返回练习室 (Esc)"
        >
          <ChevronLeft />
          返回
        </button>
        <strong>
          <AudioLines />
          {title}
        </strong>
        {count > 0 && (
          <small className="ktvPosition">
            {lineNumber || "—"} / {count}
          </small>
        )}
        <div className="ktvQuick" role="group" aria-label="字幕显示">
          <button aria-pressed={kana} onClick={toggleKana} title="假名 (K)">
            假名
          </button>
          <button aria-pressed={zh} onClick={toggleZh} title="中文 (C)">
            中文
          </button>
        </div>
        <button
          className="ktvSettingsTrigger"
          aria-label="歌词设置"
          aria-expanded={mode.settings}
          onClick={() => mode.setSettings(!mode.settings)}
        >
          <SlidersHorizontal />
        </button>
        <button
          aria-label={mode.full ? "退出全屏" : "进入全屏"}
          title="全屏 (F)"
          onClick={mode.fullscreen}
        >
          {mode.full ? <Minimize /> : <Maximize />}
        </button>
      </div>
      {mode.notice && (
        <small className="ktvNotice" role="status">
          {mode.notice}
        </small>
      )}
      {mode.settings && (
        <div
          className="ktvSettings"
          ref={settings}
          role="group"
          aria-label="跟唱偏好"
        >
          <strong>歌词样式</strong>
          <div className="ktvOptions">
            {["叠加在视频上", "视频下方"].map((name, i) => (
              <button
                key={name}
                aria-pressed={prefs.overlay === (i === 0)}
                onClick={() => update({ overlay: i === 0 })}
              >
                {name}
              </button>
            ))}
          </div>
          <label>字体
            <select value={prefs.font} onChange={e => update({font: +e.target.value})}>
              {["默认", "明朝体", "黑体"].map((name,i) => <option key={name} value={i}>{name}</option>)}
            </select>
          </label>
          {prefs.overlay && <label>歌词上移
            <input type="range" min={0} max={20} step={5} value={prefs.lift}
              onChange={e => update({lift: +e.target.value})} />
            {prefs.lift}%
          </label>}
          <label>
            字号
            <input
              type="range"
              min="65"
              max="150"
              step="5"
              value={prefs.size}
              onChange={(e) => update({ size: +e.target.value })}
            />
            {prefs.size}%
          </label>
          <label>
            描边
            <input
              type="range"
              min="0"
              max="4"
              value={prefs.outline}
              onChange={(e) => update({ outline: +e.target.value })}
            />
            {prefs.outline}px
          </label>
          <div className="ktvPalette">
            变色
            {palette.map((color, i) => (
              <button
                key={color}
                aria-label={["樱粉", "青绿", "金黄", "藤紫"][i]}
                aria-pressed={prefs.color === color}
                style={{ backgroundColor: color }}
                onClick={() => update({ color })}
              />
            ))}
          </div>
          <strong>播放与伴唱</strong>
          <label>起唱倒计时
            <select value={prefs.cue} onChange={e => update({cue: +e.target.value})}>
              {[0,3,5,10].map(n => <option key={n} value={n}>{n ? n+" 秒" : "关闭"}</option>)}
            </select>
          </label>
          <label>控制栏隐藏
            <select value={prefs.hide} onChange={e => update({hide: +e.target.value})}>
              {[0,3,5,8].map(n => <option key={n} value={n}>{n ? n+" 秒后" : "始终显示"}</option>)}
            </select>
          </label>
          <div className="ktvOptions">
            <button disabled={!partnerAvailable} aria-pressed={prefs.partner && partnerAvailable}
              onClick={() => update({partner: !prefs.partner})}>全屏显示伴侣</button>
          </div>
          {!partnerAvailable && <small>请在桌面练歌模式中先启用并显示伴侣。</small>}
          <small>
            空格 播放 / 暂停　← → 上一句 / 下一句
            <br />R 循环　K 假名　C 中文　F 全屏　Esc 返回
          </small>
          <div className="ktvOptions">
            <button onClick={() => update(defaults)}>恢复样式</button>
            <button className="primary" onClick={() => mode.setSettings(false)}>
              完成
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function CaptionRest({
  cue = 5,
  remaining,
  rest,
  intro,
}: {
  cue?: number;
  remaining: number;
  rest: number;
  intro: boolean;
}) {
  if (rest < 2000 || remaining <= 0) return null;
  const seconds = Math.ceil(remaining / 1000);
  const countdown = seconds <= cue;
  const leadIn = Math.min(cue * 1000, rest);
  return (
    <small className="ktvRest">
      {countdown ? (
        <>
          <span
            className="ktvRing"
            aria-hidden="true"
            style={
              {
                "--progress": (1 - remaining / leadIn) * 360 + "deg",
              } as CSSProperties
            }
          >
            <span>♪</span>
          </span>
          <span key={seconds} className="cueTime">
            {seconds > 1 ? seconds + " 秒后起唱" : "准备起唱"}
          </span>
        </>
      ) : (
        <>
          <AudioLines />
          {intro ? "前奏" : "间奏"}
        </>
      )}
    </small>
  );
}

function KtvLine({
  row,
  role,
  reveal,
  replacing,
  pos,
  sweep,
  duration,
  kana,
  zh,
}: {
  row: Line;
  role: "live" | "waiting" | "departing";
  reveal: boolean;
  replacing: boolean;
  pos: number;
  sweep: number;
  duration: number;
  kana: boolean;
  zh: boolean;
}) {
  // The next preview shares a slot with the retiring text. Keep its start
  // time stable when the outgoing node is removed.
  const [startDelay] = useState(replacing ? 120 : 0);
  const revealId = reveal ? row.id : undefined;
  const { ref } = useCaptionReveal<HTMLDivElement>(
    revealId,
    row.jp,
    startDelay,
  );
  return (
    <div
      className={"ktvLine " + role}
      aria-hidden={role === "departing" || undefined}
      style={
        {
          "--fit": 85 / Math.max(1, Array.from(row.jp).length) + "vw",
        } as CSSProperties
      }
    >
      <div lang="ja" className="ktvText" ref={ref}>
        <span
          className="karaoke"
          key={sweep}
          style={
            {
              "--elapsed": role === "waiting" ? 0 : Math.max(0, pos - row.a),
            } as CSSProperties
          }
        >
          <Furigana text={row.jp} line={row} kana={kana} duration={duration} />
        </span>
      </div>
      {zh && (
        <small className="ktvZh">
          <CaptionText id={revealId} text={row.zh} startDelay={startDelay} />
        </small>
      )}
    </div>
  );
}

export function KtvLyrics({
  lines: source,
  pos,
  duration,
  sweep,
  kana,
  zh,
  prefs,
  loopEnd,
}: {
  lines: Line[];
  pos: number;
  duration: number;
  sweep: number;
  kana: boolean;
  zh: boolean;
  prefs: typeof defaults;
  loopEnd?: number;
}) {
  const [tokens, setTokens] = useState(
    new Map<string, Awaited<ReturnType<typeof readTokens>>>(),
  );
  const texts = JSON.stringify(
    source.filter((l) => l.ktvBreaks?.length).map((l) => l.jp),
  );
  useEffect(() => {
    let active = true;
    const pending: string[] = JSON.parse(texts);
    if (pending.length)
      Promise.all(
        pending.map(async (jp) => [jp, await readTokens(jp)] as const),
      ).then((items) => {
        if (active) setTokens(new Map(items));
      });
    return () => {
      active = false;
    };
  }, [texts]);
  const lines = useMemo(
    () =>
      texts === "[]"
        ? source
        : source
            .flatMap((l) =>
              l.ktvBreaks?.length
                ? ktvSegments(l, blocks(l, tokens.get(l.jp) ?? []), duration)
                : [l],
            )
            .sort((a, b) => a.a - b.a),
    [source, tokens, duration, texts],
  );
  const index = lines.findLastIndex((l) => l.a <= pos);
  const current = lines[index];
  const singing =
    current && (!current.b || current.b > pos) && (!duration || pos < duration);
  // A split within this lyric is still sung before the player loops back.
  const candidate = lines[index + 1];
  const next =
    loopEnd !== undefined && candidate?.a >= loopEnd ? undefined : candidate;
  const { leaving, promoted, finish } = useCaptionTransition(
    singing ? current : undefined,
    next,
  );
  const remaining = next ? next.a - pos : 0;
  const rest = next ? next.a - (current?.b || 0) : 0;
  const style = {
    "--ktv-font": fonts[prefs.font],
    "--lift": prefs.lift + "dvh",
    "--sung": prefs.color,
    "--outline": prefs.outline + "px",
    "--scale": prefs.size / 100,
  } as CSSProperties;
  return (
    <div className="ktvLyrics lyrics" style={style}>
      {!lines.length ? (
        <small>暂无歌词，可返回练习室导入 LRC</small>
      ) : (
        [0, 1].map((slot) => {
          const active = slot === index % 2 && singing;
          const row = active
            ? current
            : slot === (index + 1) % 2
              ? next
              : undefined;
          const outgoing = !active ? leaving : undefined;
          return (
            <div
              key={slot}
              className={
                "ktvSlot" + (active ? " singing" : row ? " upcoming" : "")
              }
              onAnimationEnd={(e) => {
                if (e.animationName === "ktv-depart") finish();
              }}
            >
              {[outgoing, row].map(
                (item) =>
                  item && (
                    <KtvLine
                      key={item.id}
                      row={item}
                      role={
                        item === outgoing
                          ? "departing"
                          : active
                            ? "live"
                            : "waiting"
                      }
                      reveal={item === row && !(active && promoted)}
                      replacing={!!outgoing && item === row}
                      {...{ pos, duration, kana, zh, sweep }}
                    />
                  ),
              )}
              {!row && singing && loopEnd !== undefined && !next && (
                <small className="ktvRest">
                  <Repeat2 />
                  单句循环
                </small>
              )}
              {!row && !singing && next && (
                <CaptionRest
                  cue={prefs.cue}
                  remaining={remaining}
                  rest={rest}
                  intro={index < 0}
                />
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
