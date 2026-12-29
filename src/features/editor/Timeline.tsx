import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm";
import { SegmentedControl } from "../../components/Controls";
import { Modal } from "../../components/Modal";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Headphones,
  Maximize2,
  Minimize2,
  ChevronDown,
  ChevronUp,
  ListMusic,
  Crosshair,
  Keyboard,
  Check,
  AudioLines,
} from "lucide-react";
import { type Line, time, empty } from "../../domain/model.ts";
import { type Control } from "../player/player.tsx";
import { blocks } from "../../domain/reading/ruby.ts";
import { type Token } from "../../domain/reading/study.ts";
import { cachedTokens, readTokens } from "../reading/Furigana.tsx";
import { AlignButton } from "../alignment/AlignButton.tsx";

import { kanji } from "../../domain/reading/reading-parts.ts";
import { Proof, type WordRange } from "./Proof";
import { AudioSource, LocalAudio, Wave } from "./Wave.tsx";
import { serializeRuby } from "../../domain/lyrics/ruby-format.ts";
import { LyricsTool, type LyricSeed } from "../lyrics/LyricsTool";
import { download } from "../../browser/download";
import {
  trimLine,
  tracks,
  locate,
  editPoint,
  issues,
  shiftRange,
  stamp,
  type Point,
  type Clip,
} from "../../domain/lyrics/timeline.ts";
import "./timeline.css";

type Props = {
  seed?: LyricSeed;
  lookup: { current: ((offset: number) => void) | null };
  playingLine?: Line;
  lines: Line[];
  focus?: Line;
  name: string;
  pos: number;
  controller: { current: Control | null };
  save: (lines: Line[]) => Promise<boolean>;
  stopLoop: () => void;
};
const noMarks: number[] = [];
const first: Point = { lane: "line", i: 0 };
const endPoint: Point = { lane: "line", i: 1 };
function same(a: Point, b: Point) {
  return a.i === b.i && a.lane === b.lane && a.block === b.block;
}
type Drag = { x: number; start: number; scale: number; p: Point };
export function Timeline({
  seed,
  lookup,
  playingLine,
  lines,
  focus,
  name,
  pos,
  controller,
  save,
  stopLoop,
}: Props) {
  const ask = useConfirm();

  const [expanded, expand] = useState(() => {
    try {
      return localStorage.getItem("uta:timelineOpen") !== "false";
    } catch {
      return true;
    }
  });
  const [form, openForm] = useState<"编辑" | "插入" | null>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () =>
      setFull(
        document.fullscreenElement === list.current?.closest(".editingTime"),
      );
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const [selection, selectWord] = useState<WordRange>();
  const [id, select] = useState(focus?.jp ? focus.id : ""),
    [anchor, extend] = useState("");
  const [point, choose] = useState<Point>(first);
  const [tokens, setTokens] = useState(() => {
    // Render already annotated lyrics once. Request only missing lines below.
    const initial = new Map<string, Token[]>();
    for (const { jp } of lines) {
      const cached = cachedTokens(jp);
      if (cached) initial.set(jp, cached);
    }
    return initial;
  });
  const [delta, setDelta] = useState("100"),
    [zoom, setZoom] = useState(1);
  const [message, say] = useState(""),
    [status, report] = useState("自动保存");
  const [draft, setDraft] = useState<Line>();
  const undo = useRef<Line[][]>([]),
    redo = useRef<Line[][]>([]),
    revision = useRef(0);
  const drag = useRef<Drag | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const duration = controller.current?.duration() || 0;
  useEffect(() => {
    let live = true;
    const missing = [
      ...new Set(lines.map((l) => l.jp).filter((s) => s && !tokens.has(s))),
    ];
    if (missing.length)
      void Promise.all(missing.map(readTokens)).then((data) => {
        if (live)
          setTokens(
            new Map([
              ...tokens,
              ...missing.map((s, i) => [s, data[i]] as const),
            ]),
          );
      });
    return () => {
      live = false;
    };
  }, [lines, tokens]);
  useEffect(
    () => () => {
      controller.current?.stopSample();
    },
    [],
  );
  const rows = useMemo(() => {
    const lyrics = lines.filter((l) => l.jp.trim());
    return lyrics.map((line, i) => {
      const parts = blocks(line, tokens.get(line.jp) ?? []);
      return {
        line,
        parts,
        flags: tokens.has(line.jp)
          ? issues(line, parts, lyrics[i + 1], duration)
          : [],
      };
    });
  }, [lines, tokens, duration]);
  const index = Math.max(
    0,
    rows.findIndex((r) => r.line.id === id),
  );
  const selected = rows[index];
  const original = selected?.line;
  const [windowRange, pinRange] = useState<{
    id: string;
    from: number;
    to: number;
  }>();
  const line = draft ?? original;
  const left = rows.findIndex((r) => r.line.id === anchor);
  const range =
    left < 0 ? [index, index] : [Math.min(index, left), Math.max(index, left)];
  const loading = rows.some((r) => !tokens.has(r.line.jp));
  const t = useMemo(
    () =>
      line
        ? tracks(
            line,
            draft ? blocks(line, tokens.get(line.jp) ?? []) : selected.parts,
            duration,
          )
        : undefined,
    [line, draft, selected, tokens, duration],
  );
  const target = t ? locate(t, point) : undefined;
  useEffect(() => {
    if (t && !target && !drag.current) choose(first);
  }, [t, target]);
  useEffect(() => {
    if (drag.current || !canvas.current || !target) return;
    const view = canvas.current.parentElement!;
    const el = canvas.current.querySelector<HTMLElement>(
      ".cut.picked,.clip.picked",
    );
    if (
      el &&
      (el.offsetLeft < view.scrollLeft ||
        el.offsetLeft > view.scrollLeft + view.clientWidth - 16)
    )
      view.scrollLeft = el.offsetLeft - view.clientWidth / 3;
  }, [zoom, index, point, expanded]);
  function go(n: number, more = false, keepPlaying = false) {
    const row = rows[n];
    if (!row) return;
    if (!keepPlaying) {
      stopLoop();
      controller.current?.pause();
      controller.current?.jump(row.line.a, false);
    }
    extend(more ? anchor || original.id : "");
    selectWord(undefined);
    select(row.line.id);
    choose(first);
    say("");
    if (canvas.current?.parentElement)
      canvas.current.parentElement.scrollLeft = 0;
  }
  function pickWord(value?: WordRange, fromCaption = false) {
    selectWord(value);
    if (!value) return;
    const n = rows.findIndex((r) => r.line.id === value.id);
    if (n < 0) return;
    stopLoop();
    controller.current?.pause();
    if (!fromCaption && (n !== index || playingLine?.id !== value.id))
      controller.current?.jump(rows[n].line.a, false);
    select(value.id);
    extend("");

    const row = rows[n];
    const i = tracks(row.line, row.parts, duration).offsets.indexOf(
      value.start,
    );
    choose(i >= 0 ? { lane: "char", i } : first);
    say("");
  }
  useEffect(() => {
    lookup.current = (offset) => {
      const row = rows.find((r) => r.line.id === playingLine?.id);
      const b = row?.parts.find((p) => p.start <= offset && p.end > offset);
      if (row && b?.base.trim())
        pickWord({ id: row.line.id, start: b.start, end: b.end }, true);
    };
    return () => {
      lookup.current = null;
    };
  });
  const removal = useRef<string | number | undefined>(undefined);
  function dismissRemoval() {
    if (removal.current !== undefined) toast.dismiss(removal.current);
    removal.current = undefined;
  }
  useEffect(
    () => () => {
      revision.current++;
      dismissRemoval();
    },
    [],
  );
  function write(next: Line[]) {
    dismissRemoval();
    const rev = ++revision.current;
    report("保存中…");
    return save([...next]).then((ok) => {
      if (rev === revision.current)
        report(ok ? "已保存" : "保存失败，请导出备份");
      return ok;
    });
  }
  function commit(next: Line[]) {
    undo.current.push(lines);
    if (undo.current.length > 80) undo.current.shift();
    redo.current = [];
    say("");
    return write(next);
  }
  function history(back: boolean) {
    if (drag.current) return;
    const [from, to] = back ? [undo, redo] : [redo, undo];
    const next = from.current.pop();
    if (!next) return;
    to.current.push(lines);
    if (next.length !== lines.length) {
      const ids = new Set(lines.map((l) => l.id));
      const restored = next.find((l) => !ids.has(l.id));
      const remaining = next.filter((l) => l.jp.trim());
      const target =
        restored ?? remaining[Math.min(index, remaining.length - 1)];
      stopLoop();
      controller.current?.pause();
      if (target) controller.current?.jump(target.a, false);
      select(target?.id ?? "");
      selectWord(undefined);
      extend("");
      choose(first);
    }
    write(next);
    say(back ? "已撤销" : "已重做");
  }
  const restoreLatest = useRef(history);
  useEffect(() => {
    restoreLatest.current = history;
  });
  async function deleteLine(index: number) {
    const original = rows[index]?.line;
    if (!original || drag.current) return;
    const warning =
      original.analysis ||
      original.terms?.length ||
      original.note ||
      original.grammar ||
      original.grade ||
      original.understood ||
      original.memorized ||
      original.word
        ? "本句关联的笔记、收藏和练习标记也会移除。"
        : "本句的译文、注音和打点也会移除。";
    if (
      !(await ask(
        "删除本句",
        "确认删除",
        "删除当前版本的这一句？\n\n" +
          stamp(original.a) +
          "　" +
          original.jp +
          "\n\n" +
          warning +
          "其他句子的时间不变。",
      ))
    )
      return;
    if (rows.length > 1) go(index + 1 < rows.length ? index + 1 : index - 1);
    else {
      stopLoop();
      controller.current?.pause();
      selectWord(undefined);
      extend("");
      select("");
    }
    const result = commit(lines.filter((l) => l.id !== original.id));
    const rev = revision.current;
    if ((await result) && rev === revision.current) {
      if (document.fullscreenElement) {
        say("已删除本句，可撤销。");
        return;
      }
      removal.current = toast.success("已删除本句", {
        action: {
          label: "恢复本句",
          onClick: () => {
            if (rev === revision.current) restoreLatest.current(true);
          },
        },
      });
    }
  }
  function apply(next: Line) {
    if (
      next.a < (rows[index - 1]?.line.a ?? -1) ||
      next.a >= (rows[index + 1]?.line.a ?? Infinity)
    )
      throw Error("句首不能跨过相邻句，请使用选区偏移。");
    commit(lines.map((l) => (l === original ? next : l)));
  }
  function attempt(fn: () => void) {
    try {
      fn();
    } catch (e) {
      say(e instanceof Error ? e.message : "时间无效");
    }
  }
  function move(ms: number, tap = false) {
    if (!t || !target || drag.current) return;
    attempt(() => {
      apply(editPoint(t, point, ms, duration, tap));
      if (tap) {
        if (point.lane === "line") {
          if (!point.i) choose(endPoint);
          else if (rows[index + 1]) {
            select(rows[index + 1].line.id);
            choose(first);
            extend("");
          }
        } else {
          const next = { ...point, i: point.i + 1 };
          if (locate(t, next)) choose(next);
        }
      }
    });
  }
  function sample(a: number, b: number) {
    if (b <= a) return say("选段没有时长，请先调整分界。");
    stopLoop();
    say(
      controller.current?.sample(a, b)
        ? ""
        : "请先加载播放器，B 站精确试听需要同步扩展。",
    );
  }
  function audition() {
    if (!target || !t) return;
    if (point.lane === "line") sample(line.a, t.end);
    else sample(target.start, target.end);
  }
  function shift(all: boolean) {
    const selectedRows = all ? rows : rows.slice(range[0], range[1] + 1);
    attempt(() =>
      commit(
        shiftRange(
          lines,
          new Set(selectedRows.map((r) => r.line.id)),
          Number(delta),
          duration,
        ),
      ),
    );
  }
  function pointerDown(
    e: PointerEvent<HTMLButtonElement>,
    p: Point,
    n: number,
  ) {
    if (!canvas.current || e.button !== 0 || !t || draft || drag.current)
      return;
    choose(p);
    say("");
    controller.current?.pause();
    if (p.lane === "line") pinRange({ id: original.id, from, to });
    drag.current = {
      x: e.clientX,
      start: n,
      p,
      scale: span / canvas.current.clientWidth,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointerMove(e: PointerEvent<HTMLButtonElement>, done: boolean) {
    const d = drag.current;
    if (!d || !original || !e.currentTarget.hasPointerCapture(e.pointerId))
      return;
    if (done) {
      drag.current = null;
      setDraft(undefined);
    }
    const n = d.start + Math.round((e.clientX - d.x) * d.scale);
    if (n === d.start) {
      say("");
      setDraft(undefined);
      return;
    }
    attempt(() => {
      const next = editPoint(
        tracks(original, selected.parts, duration),
        d.p,
        n,
        duration,
      );
      say("");
      if (done) apply(next);
      else setDraft(next);
    });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        (!t && !(e.ctrlKey || e.metaKey)) ||
        e.altKey ||
        e.isComposing ||
        document.querySelector(
          ".stage.ktv,dialog[open],[role=alertdialog],.songFinder",
        ) ||
        drag.current ||
        (e.key === "Enter" &&
          e.target instanceof HTMLElement &&
          !!e.target.closest(
            "button:not(.cut):not(.clip):not(.inspector .primary)",
          )) ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      const k = e.key.toLowerCase();
      if (
        !(e.ctrlKey || e.metaKey) &&
        (!expanded ||
          (e.target instanceof HTMLElement &&
            !!e.target.closest(".rubyEditor,summary,.cueFilters,.lyricTool")))
      )
        return;
      if (e.ctrlKey || e.metaKey) {
        if (!["z", "y"].includes(k)) return;
        history(k === "z" && !e.shiftKey);
      } else if (k === " ") {
        if (!e.repeat) controller.current?.toggle();
      } else if (k === "enter" || k === "t") {
        if (!e.repeat) move(controller.current?.read() ?? pos, true);
      } else if (k === "a" || k === "d")
        move(
          (target?.start ?? 0) + (k === "a" ? -1 : 1) * (e.shiftKey ? 100 : 10),
        );
      else if (k === "arrowup" || k === "arrowdown")
        go(index + (k === "arrowup" ? -1 : 1), e.shiftKey);
      else if (k === "s") audition();
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  });
  const [initialSeed, clearSeed] = useState(seed);
  const tools = (
    <LyricsTool
      name={name}
      lines={lines}
      duration={duration}
      editor={{
        seed: initialSeed,
        position: pos,
        ruby: loading
          ? undefined
          : () => download(name + "-Ruby", lines, serializeRuby(rows)),
      }}
      jump={(ms) => {
        stopLoop();
        controller.current?.jump(ms);
      }}
      save={async (next) => {
        stopLoop();
        controller.current?.pause();
        clearSeed(undefined);
        extend("");
        selectWord(undefined);
        select(next.find((l) => l.jp.trim())?.id ?? "");
        choose(first);
        return commit(next);
      }}
    />
  );
  if (!t || !original || !line)
    return (
      <aside className="panel cuePanel emptyEditor">
        <div className="cueBar editorHeading">
          <strong>
            <ListMusic />
            歌词编辑
          </strong>
          {!!redo.current.length && (
            <button onClick={() => history(false)}>
              <Redo2 />
              重做
            </button>
          )}
        </div>
        {tools}
        <div className="editorStart">
          <AudioLines aria-hidden="true" />
          <h3>从第一句开始</h3>
          <button className="primary" onClick={() => openForm("插入")}>
            新增首句
          </button>
        </div>
        {form && (
          <LineForm
            inserting
            duration={duration}
            close={() => openForm(null)}
            save={(item) => {
              commit([...lines, item].sort((a, b) => a.a - b.a));
              select(item.id);
              openForm(null);
            }}
          />
        )}
        {undo.current.length ? (
          <>
            <p>当前版本已没有歌词。</p>
            <div className="cueBar">
              <button aria-label="撤销" onClick={() => history(true)}>
                <Undo2 />
                撤销删除
              </button>
              <small role="status">{status}</small>
            </div>
          </>
        ) : (
          <p>可查找或导入已有歌词，也可以点「生成 LRC」为纯文本制作时间轴。</p>
        )}
      </aside>
    );
  const baseEnd = original.b || tracks(original, selected.parts, duration).end;
  // Keep the ruler steady after releasing a sentence handle.
  const pinned =
    windowRange?.id === original.id &&
    original.a >= windowRange.from &&
    baseEnd <= windowRange.to
      ? windowRange
      : undefined;
  const from = pinned?.from ?? Math.max(0, original.a - 700),
    to = pinned?.to ?? Math.max(original.a + 200, baseEnd) + 700,
    span = to - from;
  const percent = (n: number) => ((n - from) / span) * 100 + "%";
  function seek(n: number) {
    stopLoop();
    controller.current?.pause();
    controller.current?.jump(
      Math.min(duration || Infinity, Math.max(0, n)),
      false,
    );
  }
  const text = target?.label ?? "选择分界";
  const word = t.words.find(
    (w) => target && w.start <= target.start && w.end > target.start,
  );
  function handle(p: Point, n: number, label: string) {
    return (
      <button
        key={p.lane + "-" + p.block + "-" + p.i}
        aria-label={"调整" + label}
        title={label + " · " + stamp(n)}
        className={
          "cut " +
          (n === from ? "atStart " : "") +
          (same(point, p) ? "picked" : "")
        }
        style={{ left: percent(n) }}
        onPointerDown={(e) => pointerDown(e, p, n)}
        onPointerMove={(e) => pointerMove(e, false)}
        onPointerUp={(e) => pointerMove(e, true)}
        onPointerCancel={() => {
          drag.current = null;
          setDraft(undefined);
        }}
        aria-pressed={same(point, p)}
        onClick={() => choose(p)}
      />
    );
  }
  function clips(items: Clip[]) {
    return items.map((c, i) => (
      <button
        key={i}
        style={{
          left: percent(c.start),
          width: ((c.end - c.start) / span) * 100 + "%",
        }}
        className={"clip " + (same(c.point, point) ? "picked" : "")}
        aria-pressed={same(c.point, point)}
        title={c.label + " · 双击试听"}
        onClick={() => {
          choose(c.point);
          if (c.point.lane !== "line") {
            const offset =
              c.point.lane === "char" ? t?.offsets[c.point.i] : c.point.block;
            const b = selected.parts.find(
              (p) =>
                offset !== undefined && offset >= p.start && offset < p.end,
            );
            if (
              b?.base.trim() &&
              (b.source || b.reading || kanji.test(b.base))
            ) {
              selectWord({ id: line.id, start: b.start, end: b.end });
            }
          }
          say("");
        }}
        onDoubleClick={() => sample(c.start, c.end)}
      >
        {c.label}
      </button>
    ));
  }
  const shiftText =
    range[0] === range[1]
      ? "偏移本句"
      : "偏移选区 · " + (range[1] - range[0] + 1) + " 句";
  return (
    <LocalAudio>
      <aside className="panel cuePanel">
        <div className="cueBar editorHeading">
          <strong>
            <ListMusic />
            歌词编辑
          </strong>
          <small
            role="status"
            className={
              status === "已保存"
                ? "saved"
                : status.includes("失败")
                  ? "pink"
                  : undefined
            }
          >
            {status === "已保存" && <Check />}
            {status}
          </small>
          <button
            disabled={!undo.current.length}
            aria-label="撤销"
            title="撤销 Ctrl+Z"
            onClick={() => history(true)}
          >
            <Undo2 />
          </button>
          <button
            disabled={!redo.current.length}
            aria-label="重做"
            title="重做 Ctrl+Y"
            onClick={() => history(false)}
          >
            <Redo2 />
          </button>
          {document.fullscreenEnabled && (
            <button
              className={full ? undefined : "desktopOnly"}
              aria-label={full ? "退出全屏编辑" : "全屏编辑"}
              title={full ? "退出全屏编辑" : "全屏编辑"}
              onClick={async (e) => {
                try {
                  if (full) await document.exitFullscreen();
                  else
                    await e.currentTarget
                      .closest(".editingTime")
                      ?.requestFullscreen();
                } catch {
                  say("浏览器未允许全屏。");
                }
              }}
            >
              {full ? <Minimize2 /> : <Maximize2 />}
            </button>
          )}
          <button
            aria-controls="editorTracks"
            aria-expanded={expanded}
            onClick={() => {
              expand(!expanded);
              try {
                localStorage.setItem("uta:timelineOpen", String(!expanded));
              } catch {
                say("浏览器无法记住时间轴展开状态。");
              }
            }}
          >
            {expanded ? <ChevronUp /> : <ChevronDown />}
            {expanded ? "收起时间轴" : "展开时间轴"}
          </button>
        </div>
        {tools}
        <div className="linePanel">
          <Proof
            action={(i, action) => {
              if (action === "删除") return deleteLine(i);
              go(i);
              openForm(action === "插入" ? "插入" : "编辑");
            }}
            list={list}
            index={index}
            bounds={range}
            go={(i, more) => go(i, more || !!anchor)}
            playingId={playingLine?.id}
            locatePlaying={(i) => go(i, false, true)}
            {...{ lines, rows, loading, controller, sample }}
            focus={original}
            range={selection?.id === original.id ? selection : undefined}
            select={pickWord}

            commit={(next, msg) => {
              commit(next);
              say(msg);
            }}
          />
          <details className="batchShift">
            <summary>批量时间偏移{anchor ? " · " + shiftText : ""}</summary>{" "}
            <div className="cueBar">
              <button
                onClick={() => extend(anchor ? "" : line.id)}
                className={anchor ? "active" : ""}
              >
                {anchor ? "清除选区" : "设为起点"}
              </button>
              <input
                aria-label="偏移毫秒"
                type="number"
                step="10"
                value={delta}
                onChange={(e) => setDelta(e.target.value)}
              />{" "}
              ms
              <button onClick={() => shift(false)}>{shiftText}</button>
              <button onClick={() => shift(true)}>整体偏移</button>
            </div>
          </details>
          {form && (
            <LineForm
              key={original.id}
              line={original}
              inserting={form === "插入"}
              previous={rows[index - 1]?.line}
              next={rows[index + 1]?.line}
              track={t}
              duration={duration}
              close={() => openForm(null)}
              save={(item) => {
                if (form === "插入") {
                  commit([...lines, item].sort((a, b) => a.a - b.a));
                  select(item.id);
                } else apply(item);
                selectWord(undefined);
                extend("");
                choose(first);
                seek(item.a);
                openForm(null);
              }}
            />
          )}
        </div>
      </aside>
      <section className="panel timelineEditor" aria-label="歌词时间轴">
        <div className="cueBar timelineToolbar">
          <div className="timelineNavigation">
            <button
              aria-label="上一句"
              disabled={!index}
              onClick={() => go(index - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="下一句"
              disabled={index === rows.length - 1}
              onClick={() => go(index + 1)}
            >
              <ChevronRight />
            </button>
            <span className="trackIndex">
              {index + 1} / {rows.length}
            </span>
            <strong lang="ja" title={line.jp}>
              {line.jp}
            </strong>
            <span
              className="lineDuration"
              title={stamp(line.a) + " – " + stamp(t.end)}
            >
              {((t.end - line.a) / 1000).toFixed(2)} s
            </span>
          </div>
          <button className="hearLine" onClick={() => sample(line.a, t.end)}>
            <Headphones />
            试听本句
          </button>
          <button
            disabled={!word}
            onClick={() => word && sample(word.start, word.end)}
          >
            试听词组
          </button>
          {expanded && (
            <>
              <button
                aria-label="缩小时间轴"
                disabled={zoom === 1}
                onClick={() => setZoom(zoom / 2)}
              >
                <ZoomOut />
              </button>
              <button
                className="zoomValue"
                title="恢复 1×"
                aria-label="重置时间轴缩放"
                disabled={zoom === 1}
                onClick={() => setZoom(1)}
              >
                {zoom}×
              </button>
              <button
                aria-label="放大时间轴"
                disabled={zoom >= 8}
                onClick={() => setZoom(zoom * 2)}
              >
                <ZoomIn />
              </button>
            </>
          )}
        </div>

        <AlignButton
          video={() => controller.current?.videoSource()}
          {...{ rows, range, index, duration, loading }}
          pause={() => {
            stopLoop();
            controller.current?.pause();
          }}
          apply={(updates) => {
            const replacements = new Map(updates.map((l) => [l.id, l]));
            commit(lines.map((l) => replacements.get(l.id) ?? l));
            choose(first);
            say("已对齐 " + updates.length + " 句，可撤销。");
          }}
        />
        <div id="editorTracks" hidden={!expanded}>
          <div className="trackGrid">
            <div className="laneNames" data-lane={point.lane}>
              <span>时间</span>
              <span>波形</span>
              <span>句子</span>
              <span>原文</span>
              <span>假名</span>
            </div>
            <div className="trackScroll">
              <div
                className="trackBody"
                ref={canvas}
                style={{ width: zoom * 100 + "%" }}
              >
                <div
                  className="ruler"
                  onClick={(e) => {
                    seek(
                      Math.round(
                        from +
                          ((e.clientX -
                            e.currentTarget.getBoundingClientRect().left) /
                            e.currentTarget.clientWidth) *
                            span,
                      ),
                    );
                  }}
                >
                  {Array.from({ length: 8 * zoom }, (_, i) => (
                    <time key={i}>
                      {stamp(Math.round(from + (i * span) / (zoom * 8)))}
                    </time>
                  ))}
                </div>
                <div className="audioTrack">
                  <Wave
                    resolution={1200 * zoom}
                    label="时间轴波形"
                    start={from}
                    length={span}
                    times={noMarks}
                    index={-1}
                    move={(n) => {
                      seek(from + n);
                    }}
                  />
                </div>
                <div className="lane sentences">
                  {clips([
                    { start: line.a, end: t.end, label: line.jp, point: first },
                  ])}
                  {handle(first, line.a, "句首")}
                  {handle(endPoint, t.end, "句尾")}
                </div>
                <div className="lane characters">
                  {clips(t.chars)}
                  {t.edges.map((n, i) =>
                    handle({ lane: "char", i }, n, "原文分界 " + (i + 1)),
                  )}
                </div>
                <div className="lane readings">
                  {clips(t.sounds)}
                  {t.sounds.map(
                    (c) =>
                      c.point.i > 0 &&
                      handle(
                        c.point,
                        c.start,
                        "假名 " + c.label + " " + c.point.i,
                      ),
                  )}
                  {!t.sounds.length && <small>此句暂无汉字注音</small>}
                </div>
                {target && (
                  <div
                    className="chosenMarker"
                    style={{ left: percent(target.start) }}
                  />
                )}
                {pos >= from && pos <= to && (
                  <div className="playhead" style={{ left: percent(pos) }} />
                )}
              </div>
            </div>
          </div>

          <div className="cueBar inspector">
            <strong data-lane={point.lane}>
              {point.lane === "char"
                ? "原文"
                : point.lane === "kana"
                  ? "假名"
                  : "句子"}{" "}
              · {text}
            </strong>
            <button
              aria-label="定位分界"
              title="跳到选中分界"
              disabled={!target}
              onClick={() => target && seek(target.start)}
            >
              <Crosshair />
            </button>
            <form
              key={original.id + "-" + target?.start + "-" + text}
              onSubmit={(e) => {
                e.preventDefault();
                const input = e.currentTarget.elements.namedItem(
                  "timestamp",
                ) as HTMLInputElement;
                attempt(() => move(time(input.value)));
                input.blur();
              }}
            >
              <input
                name="timestamp"
                aria-label="分界时间"
                defaultValue={stamp(target?.start ?? 0)}
              />
              <button>应用</button>
            </form>
            <button onClick={() => move((target?.start ?? 0) - 10)}>
              −10 ms
            </button>
            <button onClick={() => move((target?.start ?? 0) + 10)}>
              +10 ms
            </button>
            <button
              className="primary"
              onClick={() => move(controller.current?.read() ?? pos, true)}
            >
              打点 Enter
            </button>
            <button onClick={audition}>试听选段</button>
            <time title="当前播放时间">{stamp(pos)}</time>
          </div>
        </div>
        {message && (
          <p
            className={message.startsWith("已") ? "editorNotice" : "pink"}
            role={message.startsWith("已") ? "status" : "alert"}
          >
            {message}
          </p>
        )}
        <div className="trackExtras" hidden={!expanded}>
          <AudioSource />
          <details className="editorHelp">
            <summary>
              <Keyboard />
              时间轴操作与快捷键
            </summary>
            <small>
              拖动分界调时，双击色块试听。空格播放 / 暂停，Enter 连续打点，A / D
              微调 10 ms，按住 Shift 调 100 ms，↑ ↓ 换句，S 试听。首拍跟随原文。
            </small>
          </details>
        </div>
      </section>
    </LocalAudio>
  );
}
function LineForm({
  line,
  inserting,
  previous,
  next,
  track,
  duration,
  close,
  save,
}: {
  line?: Line;
  inserting: boolean;
  previous?: Line;
  next?: Line;
  track?: ReturnType<typeof tracks>;
  duration: number;
  close: () => void;
  save: (item: Line) => void;
}) {
  const ask = useConfirm();

  const [before, place] = useState(false);
  const [error, warn] = useState("");
  const [text, write] = useState(inserting ? "" : line!.jp);
  const [cuts, split] = useState(line?.ktvBreaks ?? []);

  const left = before ? previous : line,
    right = before ? line : next;
  const end = right?.a ?? (duration || (left?.b || left?.a || 0) + 3000);
  const start = left ? left.b || left.a + 3000 : Math.max(0, end - 3000);
  const gap = start < end;
  const a = !inserting
    ? line!.a
    : gap
      ? start
      : Math.floor(((left?.a ?? 0) + end) / 2);
  const b = !inserting ? line!.b : Math.min(end, a + 3000);
  const editedText = !inserting && text === line!.jp ? text : text.trim();
  const changed = !inserting && editedText !== line!.jp;
  return (
    <Modal
      className="lineForm"
      icon={ListMusic}
      title={inserting ? "插入歌词" : "编辑本句"}
      closeLabel="关闭句子编辑"
      close={close}
    >
      {inserting && line && (
        <>
          <small>{line.jp}</small>
          <SegmentedControl
            label="插入位置"
            options={["在前面插入", "在后面插入"]}
            index={before ? 0 : 1}
            onSelect={(i) => {
              place(!i);
              warn("");
            }}
          />
          {!gap && (
            <small>此处没有空档，请核对时间。不会自动移动相邻歌词。</small>
          )}
        </>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const get = (name: string) => String(data.get(name) || "").trim();
          try {
            const jp = editedText,
              a = time(get("a")),
              b = get("b") ? time(get("b")) : 0;
            if (!jp) throw Error("请填写日文原句。");
            if (
              (get("b") && b <= a) ||
              (duration && (a >= duration || b > duration))
            )
              throw Error("请检查起止时间。");
            if (inserting) {
              if ((left && a <= left.a) || (right && a >= right.a))
                throw Error(
                  "请将起点设在相邻句首之间。若没有空间，请先调整相邻句。",
                );
              if (
                ((left?.b ?? 0) > a || (right && b > right.a)) &&
                !(await ask(
                  "歌词时间重叠",
                  "仍要插入",
                  "插入后将与相邻歌词重叠，仍要插入吗？",
                ))
              )
                return;
              save({ ...empty(a), jp, b, zh: get("zh"), kana: get("kana") });
              return;
            }
            if (
              changed &&
              (line!.analysis ||
                line!.cues?.length ||
                line!.ruby?.length ||
                line!.kana ||
                cuts.length) &&
              !(await ask(
                "改写歌词原文",
                "确认改写",
                "改写原文会清除本句精读、旧注音、逐字打点和 KTV 分行，继续吗？",
              ))
            )
              return;
            const base = changed
              ? {
                  ...line!,
                  analysis: undefined,
                  kana: "",
                  ruby: undefined,
                  cues: undefined,
                }
              : a !== line!.a || b !== line!.b
                ? trimLine(track!, a, b || track!.end)
                : line!;
            save({
              ...base,
              a,
              b,
              jp,
              zh: get("zh"),
              kana: get("kana"),
              ktvBreaks: changed || !cuts.length ? undefined : cuts,
            });
          } catch (err) {
            warn((err as Error).message);
          }
        }}
      >
        <label>
          日文原句
          <input
            name="jp"
            autoFocus
            value={text}
            onChange={(e) => write(e.target.value)}
            required
          />
        </label>
        <label>
          整句假名（可选）
          <input
            key={String(changed)}
            name="kana"
            placeholder="留空自动注音"
            defaultValue={inserting || changed ? "" : line!.kana}
          />
        </label>
        <label>
          中文译文
          <input name="zh" defaultValue={inserting ? "" : line!.zh} />
        </label>
        <div className="pair" key={String(before)}>
          <label>
            句首
            <input name="a" defaultValue={stamp(a)} required />
          </label>
          <label>
            句尾
            <input
              name="b"
              defaultValue={b ? stamp(b) : ""}
              placeholder="自动"
            />
          </label>
        </div>
        {!inserting && !changed && track && (
          <details className="ktvCuts">
            <summary>KTV 分行 · {cuts.length + 1} 段</summary>
            <small>
              点击新段的第一个字，再点取消。共用注音的汉字保持在一起，只影响双行字幕显示，不拆分精读原句。
            </small>
            <div>
              {track.chars.map((c, i) => {
                const at = track.offsets[i],
                  active = cuts.includes(at);
                return (
                  <button
                    type="button"
                    key={at}
                    aria-pressed={active}
                    className={active ? "active" : ""}
                    disabled={
                      !active &&
                      (!i ||
                        !line!.jp.slice(at).trim() ||
                        !line!.jp.slice(0, at).trim() ||
                        track.parts.some(
                          (p) => p.reading && p.start < at && p.end > at,
                        ))
                    }
                    onClick={() =>
                      split(
                        active
                          ? cuts.filter((n) => n !== at)
                          : [...cuts, at].sort((a, b) => a - b),
                      )
                    }
                  >
                    {active ? "↵ " : ""}
                    {c.label.trim() || "␣"}
                  </button>
                );
              })}
            </div>
            {[0, ...cuts].map((at, i) => (
              <p key={at}>{line!.jp.slice(at, cuts[i])}</p>
            ))}
          </details>
        )}
        {error && <small role="alert">{error}</small>}
        <div className="modalActions">
          <button type="button" onClick={close}>
            取消
          </button>
          <button className="primary">
            {inserting ? "保存新句" : "保存本句"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
