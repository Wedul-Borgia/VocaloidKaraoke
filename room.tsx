import { Furigana } from "./Furigana.tsx";
import { LyricsTool } from "./LyricsTool";
import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Plus,
  Pencil,
  Bookmark,
  Mic2,
  Check,
  BookOpen,
} from "lucide-react";
import {
  clock,
  time,
  empty,
  states,
  source,
  grades,
  type Line,
  type Song,
  type Version,
} from "./model.ts";
import { Player, type Control } from "./player";
type Props = {
  s: Song;
  v: Version;
  start: number;
  line: string;
  change: (s: Song) => Promise<boolean>;
  enter: (v: Version, l?: Line) => void;
  show: (m: string) => void;
  back: () => void;
  position: (key: string, t: number) => void;
};
export function Room({
  s,
  v,
  start,
  line,
  change,
  enter,
  show,
  back,
  position,
}: Props) {
  const [at, tick] = useState(start),
    [selected, pick] = useState(line),
    [loop, repeat] = useState(false),
    [kana, k] = useState(true),
    [zh, z] = useState(false);
  const [edit, setEdit] = useState<Line>(),
    [log, setLog] = useState(false),
    [error, warn] = useState("");
  const controller = useRef<Control | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const current = v.lines.findLast((l) => l.a <= at && (!l.b || l.b > at));
  const focus = v.lines.find((l) => l.id === selected) || current;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    position(v.key, start);
  }, []);
  useEffect(() => {
    if (
      !loop &&
      current &&
      current.id !== selected &&
      (!focus ||
        at >= focus.a ||
        at < focus.a - 2000 ||
        (v.key !== "demo" && !v.key.startsWith("yt:")))
    )
      pick(current.id);
  }, [current?.id, loop, at]);
  useEffect(() => {
    const parent = list.current,
      el = parent?.querySelector<HTMLElement>(".active");
    if (!parent || !el) return;
    const row = el.getBoundingClientRect(),
      box = parent.getBoundingClientRect();
    if (row.bottom > box.bottom || row.top < box.top)
      parent.scrollTop += row.top - box.top - parent.clientHeight / 3;
  }, [focus?.id]);
  useEffect(() => {
    if (edit || log) {
      controller.current?.pause();
      dialog.current?.showModal();
    }
  }, [edit, log]);
  function close() {
    setEdit(undefined);
    setLog(false);
    warn("");
  }
  function save(lines: Line[], l?: Line) {
    const version = { ...v, lines: lines.sort((x, y) => x.a - y.a) };
    const history = l
      ? [
          {
            date: l.date,
            key: v.key,
            line: l.id,
            title: l.grade,
            note: l.note || l.jp,
            ref: "",
          },
          ...s.history,
        ]
      : s.history;
    return change({
      ...s,
      versions: s.versions.map((x) => (x === v ? version : x)),
      history,
    });
  }
  function jump(l: Line, play = true) {
    pick(l.id);
    controller.current?.jump(l.a, play);
    if (!l.b) repeat(false);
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
      });
      close();
      return;
    }
    try {
      const a = time(get("a")),
        b = get("b") ? time(get("b")) : 0;
      if (get("b") && b <= a) return warn("结束时间必须晚于开始时间");
      if (v.key === "demo" && (a >= 15000 || b > 15000))
        return warn("示例曲时长为 15 秒");
      const l = {
        ...edit!,
        a,
        b,
        jp: get("jp"),
        cues: edit?.jp === get("jp") ? edit.cues : undefined,
        kana: get("kana"),
        zh: get("zh"),
        grammar: get("grammar"),
        word: data.has("word"),
        note: get("note"),
        grade: get("grade"),
        date: Date.now(),
      };
      save([...v.lines.filter((x) => x.id !== l.id), l], l);
      jump(l, false);
      close();
    } catch {
      warn("请填写有效时间，例如 01:25.5");
    }
  }
  return (
    <>
      <div className="row roomTop">
        <button className="link" onClick={back}>
          <ChevronLeft />
          曲库
        </button>
        <div className="tools">
          <select
            aria-label="歌曲版本"
            value={v.key}
            onChange={(e) =>
              enter(s.versions.find((x) => x.key === e.target.value)!)
            }
          >
            {s.versions.map((x) => (
              <option value={x.key} key={x.key}>
                {source(x.key)} · {x.label}
              </option>
            ))}
          </select>
          <button onClick={() => show("version")}>
            <Plus />
            版本
          </button>
          <button onClick={() => show("edit")}>
            <Pencil />
            编辑
          </button>
        </div>
      </div>
      <div className="row">
        <h2>{s.name}</h2>
        <select
          aria-label="整曲状态"
          value={s.state}
          onChange={(e) => change({ ...s, state: e.target.value })}
        >
          {states.map((st) => (
            <option key={st}>{st}</option>
          ))}
        </select>
      </div>
      <div className="practice">
        <section>
          <Player
            v={v}
            start={start}
            line={current}
            kana={kana}
            zh={zh}
            controller={controller}
            tick={tick}
            save={(t) => position(v.key, t)}
            loop={loop ? focus : undefined}
            repeat={() => {
              if (loop) {
                repeat(false);
                return;
              }
              if (!focus?.b) {
                setEdit(focus || empty(at));
                warn("先设置 A 和 B 两个时间点，保存后再循环");
                return;
              }
              jump(focus);
              repeat(true);
            }}
          />
          <div className="tools">
            <button
              aria-pressed={kana}
              className={kana ? "active" : ""}
              onClick={() => k(!kana)}
            >
              假名
            </button>
            <button className={zh ? "active" : ""} onClick={() => z(!zh)}>
              中文
            </button>
            <button
              onClick={() => setEdit(empty(controller.current?.read() || 0))}
            >
              <Bookmark />
              记时间点
            </button>
            <button onClick={() => setLog(true)}>
              <Mic2 />
              心得 / 翻唱
            </button>
          </div>
        </section>
        <aside className="panel">
          <div className="row">
            <h3>歌词与片段</h3>
          </div>
          <LyricsTool
            name={s.name}
            lines={v.lines}
            duration={controller.current?.duration() || 0}
            jump={(t) => {
              repeat(false);
              pick("");
              controller.current?.jump(t);
            }}
            save={save}
          />
          {v.key !== "demo" &&
            s.versions.some((x) => x !== v && x.lines.length > 0) && (
              <details>
                <summary>从其他版本复制歌词</summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget),
                      src = s.versions.find((x) => x.key === form.get("from"))!;
                    const offset = Math.round(
                      Number(form.get("offset")) * 1000,
                    );
                    const copied = src.lines
                      .map((l) => ({
                        ...empty(l.a + offset),
                        b: l.b ? l.b + offset : 0,
                        jp: l.jp,
                        cues: l.cues,
                        kana: l.kana,
                        zh: l.zh,
                        grammar: l.grammar,
                      }))
                      .filter(
                        (l) =>
                          l.a >= 0 && !v.lines.some((row) => row.a === l.a),
                      );
                    if (!copied.length) return alert("没有可以添加的时间点");
                    if (
                      confirm(
                        "复制 " +
                          copied.length +
                          " 句？跳过负数和已有时间点，不复制练习记录。",
                      )
                    )
                      save([...v.lines, ...copied]);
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
          <div ref={list} className="list">
            {v.lines.map((l) => (
              <button
                key={l.id}
                className={"song " + (focus === l ? "active" : "")}
                onClick={() => jump(l)}
              >
                <small>{clock(l.a)}</small>
                <span className="grow">
                  {kana && l.jp ? (
                    <Furigana text={l.jp} manual={l.kana} />
                  ) : (
                    l.jp || l.note || "时间点"
                  )}
                </span>
                {l.grade && <small>{l.grade}</small>}
              </button>
            ))}
            {!v.lines.length && (
              <p className="hint">
                暂无歌词，可以先记录一个难点，或导入带时间戳的歌词。
              </p>
            )}
          </div>
          {focus && (
            <div className="notes">
              <div className="row">
                <strong>
                  <BookOpen /> {clock(focus.a)}{" "}
                  {focus.b ? "– " + clock(focus.b) : ""}
                </strong>
                <button onClick={() => setEdit(focus)}>
                  <Pencil />
                  编辑本句
                </button>
              </div>
              <p>{focus.grammar}</p>
              <p className="pink">{focus.note}</p>
              <div className="tools">
                {grades.map((g) => (
                  <button
                    key={g}
                    className={focus.grade === g ? "active" : ""}
                    onClick={() => {
                      const updated = { ...focus, grade: g, date: Date.now() };
                      save(
                        v.lines.map((l) => (l === focus ? updated : l)),
                        updated,
                      );
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
      {(edit || log) && (
        <dialog ref={dialog} onCancel={close}>
          <div className="row">
            <h2>{log ? "心得与翻唱" : "片段笔记"}</h2>
            <button onClick={close}>取消</button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(e.currentTarget);
            }}
          >
            {edit ? (
              <>
                <div className="pair">
                  <label>
                    A 开始时间
                    <input
                      required
                      name="a"
                      defaultValue={clock(edit.a, true)}
                    />
                  </label>
                  <label>
                    B 结束时间
                    <input
                      name="b"
                      placeholder="分:秒（可选）"
                      defaultValue={edit.b ? clock(edit.b, true) : ""}
                    />
                  </label>
                </div>
                <label>
                  难点 / 下次练什么
                  <input name="note" defaultValue={edit.note} />
                </label>
                <label>
                  日文原句
                  <input name="jp" defaultValue={edit.jp} />
                </label>
                <div className="pair">
                  <label>
                    整句假名（可选）
                    <input
                      name="kana"
                      placeholder="留空自动注音"
                      defaultValue={edit.kana}
                    />
                  </label>
                  <label>
                    中文
                    <input name="zh" defaultValue={edit.zh} />
                  </label>
                </div>
                <label>
                  词义与语法
                  <input name="grammar" defaultValue={edit.grammar} />
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="word"
                    defaultChecked={edit.word}
                  />{" "}
                  收入生词本
                </label>
                <select
                  name="grade"
                  aria-label="本句自评"
                  defaultValue={edit.grade || grades[0]}
                >
                  {grades.map((g) => (
                    <option key={g}>{g}</option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <label>
                  心得 / 调号 / 下次目标
                  <textarea name="note" />
                </label>
                <label>
                  翻唱文件名或私人链接（选填）
                  <input name="ref" />
                </label>
              </>
            )}
            <span role="alert">{error}</span>
            <button className="primary">
              <Check />
              保存记录
            </button>
          </form>
        </dialog>
      )}
    </>
  );
}
