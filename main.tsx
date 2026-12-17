import { useState, useRef, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  Library,
  BookOpen,
  Plus,
  Play,
  ArrowRight,
  ChevronRight,
  Search,
  X,
  Download,
  Upload,
  AudioLines,
  Headphones,
  Bookmark,
  BookMarked,
  Check,
  Disc3,
} from "lucide-react";
import { load, persist, backup } from "./store";
import {
  clock,
  states,
  source,
  uid,
  validate,
  videoKey,
  type Line,
  type Song,
  type Version,
} from "./model.ts";
import { Room } from "./room";
import "./style.css";

function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
const nav = ["首页", "我的曲库", "练习手帐", "生词本"];
const date = (d: number) =>
  new Date(d).toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
function App({ initial }: { initial: Song[] }) {
  const [songs, set] = useState(initial),
    [page, go] = useState(0),
    [room, open] = useState({ key: "", at: 0, line: "" });
  const [modal, show] = useState(""),
    [query, search] = useState(""),
    [filter, choose] = useState(""),
    [err, error] = useState(""),
    [failed, fail] = useState(false);
  const [incoming, preview] = useState<Song[]>([]),
    [tab, switchTab] = useState("全部记录");
  const versions = songs
    .flatMap((s) => s.versions.map((v) => ({ s, v })))
    .sort((a, b) => b.v.visited - a.v.visited);
  const lines = versions
    .flatMap(({ s, v }) => v.lines.map((l) => ({ s, v, l })))
    .sort((a, b) => b.l.date - a.l.date);
  const pending = lines.filter((x) => x.l.grade && x.l.grade !== "已唱顺");
  const recent = pending[0] || versions[0];
  const active = versions.find((x) => x.v.key === room.key);
  const logs = songs
    .flatMap((s) => s.history.map((e) => ({ s, e })))
    .sort((a, b) => b.e.date - a.e.date);
  const library = [...songs].sort(
    (a, b) =>
      Number(a.id === "demo") - Number(b.id === "demo") ||
      Math.max(...b.versions.map((v) => v.visited)) -
        Math.max(...a.versions.map((v) => v.visited)),
  );
  const latest = useRef(songs);
  function position(key: string, t: number) {
    const now = Date.now();
    update(
      latest.current.map((s) =>
        s.versions.some((x) => x.key === key)
          ? {
              ...s,
              versions: s.versions.map((v) =>
                v.key === key ? { ...v, pos: t, visited: now } : v,
              ),
            }
          : s,
      ),
    );
  }
  function update(next: Song[]) {
    latest.current = next;
    set(next);
    return persist(next, () => fail(true));
  }
  function change(song: Song) {
    return update(latest.current.map((s) => (s.id === song.id ? song : s)));
  }
  function close() {
    show("");
    error("");
  }
  function enter(v: Version, l?: Line) {
    close();
    open({
      key: v.key,
      line: l?.id || "",
      at: l ? Math.max(0, l.a - 2000) : v.pos,
    });
    go(4);
    window.scrollTo(0, 0);
  }
  function songRow(s: Song) {
    const v = [...s.versions].sort((a, b) => b.visited - a.visited)[0];
    return (
      <button key={s.id} className="song" onClick={() => enter(v)}>
        <span className={"cover " + (s.id === "demo" ? "art" : "")}>
          {s.id !== "demo" && <Disc3 />}
        </span>
        <span className="grow">
          <strong>{s.name}</strong>
          <small>
            {[s.author, s.singer].filter(Boolean).join(" / ") || source(v.key)}
            　{v.label}
          </small>
        </span>
        <span className="tag">{s.state}</span>
        <ChevronRight />
      </button>
    );
  }
  const review = pending.map(({ s, v, l }) => (
    <button key={v.key + l.id} className="song" onClick={() => enter(v, l)}>
      <span className="stamp">{clock(l.a)}</span>
      <span className="grow">
        <strong>{l.jp || l.note || s.name}</strong>
        <small>
          {s.name}　{l.note || l.grade}
        </small>
      </span>
      <Play />
    </button>
  ));
  function save(form: HTMLFormElement) {
    const f = new FormData(form),
      get = (x: string) => String(f.get(x) || "").trim();
    let key = "";
    if (modal !== "edit") {
      try {
        key = videoKey(get("url"));
      } catch {
        return error(
          "请填完整的 B 站视频或 YouTube 链接。短链 b23.tv 请先打开后复制地址。",
        );
      }
      const found = versions.find((x) => x.v.key === key);
      if (found) {
        if (confirm("已收藏在《" + found.s.name + "》，现在打开？"))
          enter(found.v);
        return;
      }
    }
    const v = {
      key,
      url: get("url"),
      label: get("label") || "伴奏",
      pos: 0,
      visited: 0,
      lines: [],
    };
    if (modal === "version" && active) {
      change({ ...active.s, versions: [...active.s.versions, v] });
      enter(v);
      return;
    }
    const info = {
      name: get("name"),
      author: get("author"),
      singer: get("singer"),
      alias: get("alias"),
    };
    if (!info.name) return error("请填写歌名");
    if (modal === "edit" && active) {
      change({
        ...active.s,
        ...info,
        versions: active.s.versions.map((x) =>
          x === active.v ? { ...x, label: v.label } : x,
        ),
      });
      close();
      return;
    }
    update([
      { ...info, id: uid(), versions: [v], history: [], state: states[0] },
      ...songs,
    ]);
    enter(v);
  }
  const conflicts = incoming.filter((x) => songs.some((s) => s.id === x.id));
  function merge(replace: boolean) {
    const next = [
      ...songs.filter((s) => !replace || !conflicts.some((x) => x.id === s.id)),
      ...incoming.filter((s) => replace || !conflicts.includes(s)),
    ];
    try {
      update(validate({ version: 1, songs: next }));
      close();
    } catch {
      error("不同歌曲包含同一个视频，请先检查备份。");
    }
  }
  return (
    <>
      <header>
        <div className="wrap bar">
          <button className="logo" onClick={() => go(0)}>
            <AudioLines />
            うたノート
          </button>
          <nav>
            {nav.map((n, i) => {
              const Icon = [House, Library, BookOpen, BookMarked][i];
              return (
                <button
                  key={n}
                  className={page === i ? "selected" : ""}
                  onClick={() => {
                    go(i);
                    window.scrollTo(0, 0);
                  }}
                >
                  <Icon />
                  {n}
                </button>
              );
            })}
          </nav>
          <button className="primary" onClick={() => show("add")}>
            <Plus />
            添加歌曲
          </button>
        </div>
      </header>
      <main className="wrap">
        {failed && <p role="alert">本机存储失败，请立即在手帐中导出备份。</p>}
        {page === 0 && (
          <>
            <section className="hero art">
              <div className="eyebrow">
                <AudioLines />
                {recent.v.visited || pending.length ? "继续练习" : "示例练习"}
                　/　{recent.v.label}
              </div>
              <h1>{recent.s.name}</h1>
              <div className="meta">
                {recent.s.author || source(recent.v.key)}　{recent.s.singer}
              </div>
              <p>
                {pending.length
                  ? clock(pending[0].l.a) +
                    "　" +
                    (pending[0].l.note || pending[0].l.jp || pending[0].l.grade)
                  : recent.v.visited
                    ? "上次练到 " + clock(recent.v.pos)
                    : recent.v.key === "demo"
                      ? "跟着伴奏，试唱三句日语歌词。"
                      : "准备好开始第一遍跟唱了吗？"}
              </p>
              <button
                className="primary big"
                onClick={() => enter(recent.v, pending[0]?.l)}
              >
                <Play fill="currentColor" />
                {recent.v.visited || pending.length ? "继续练习" : "开始练习"}
              </button>
              <span className="serial">
                UTANOTE　 /　{" "}
                {recent.v.key === "demo" ? "DEMO 01" : source(recent.v.key)}
              </span>
            </section>
            <div className="columns">
              <section>
                <div className="row">
                  <h2>
                    <Library />
                    我的曲库
                  </h2>
                  <button className="link" onClick={() => go(1)}>
                    查看全部 <ArrowRight />
                  </button>
                </div>
                <div className="panel">
                  {library.slice(0, 4).map(songRow)}
                  <button className="add" onClick={() => show("add")}>
                    <Plus />
                    收藏 B 站或 YouTube 视频
                  </button>
                </div>
              </section>
              <section>
                <div className="row">
                  <h2>
                    <Bookmark />
                    待复习 <small>{pending.length}</small>
                  </h2>
                  <button className="link" onClick={() => go(2)}>
                    练习手帐 <ArrowRight />
                  </button>
                </div>
                <div className="panel">
                  {review.length ? (
                    review.slice(0, 4)
                  ) : (
                    <div className="empty">
                      <Headphones />
                      <strong>还没有待复习的片段</strong>
                      <small>练习时点「记时间点」，把难句留在这里。</small>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </>
        )}
        {page === 1 && (
          <>
            <h2>
              <Library />
              我的曲库
            </h2>
            <div className="tools">
              <label className="search">
                <Search />
                <input
                  placeholder="搜索歌名、别名、P 主、演唱者"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <select
                aria-label="掌握状态"
                value={filter}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">全部状态</option>
                {["会唱", ...states].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
            <section className="panel">
              {library
                .filter(
                  (s) =>
                    [s.name, s.alias, s.author, s.singer]
                      .join(" ")
                      .toLowerCase()
                      .includes(query.trim().toLowerCase()) &&
                    (!filter ||
                      (filter === "会唱"
                        ? states.indexOf(s.state) > 1
                        : filter === s.state)),
                )
                .map(songRow)}
              <button className="add" onClick={() => show("add")}>
                <Plus />
                添加歌曲
              </button>
            </section>
          </>
        )}
        {page === 2 && (
          <>
            <div className="row">
              <h2>
                <BookOpen />
                练习手帐
              </h2>
              <div className="tools">
                <button onClick={() => backup(songs)}>
                  <Download />
                  导出备份
                </button>
                <label className="btn">
                  <Upload />
                  导入备份
                  <input
                    hidden
                    type="file"
                    accept=".json"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      try {
                        preview(validate(JSON.parse(await file.text())));
                        show("import");
                      } catch {
                        alert("无法识别备份，原记录未改变。");
                      }
                    }}
                  />
                </label>
              </div>
            </div>
            <div className="tools">
              {["全部记录", "待复习", "我的翻唱"].map((t) => (
                <button
                  className={tab === t ? "active" : ""}
                  key={t}
                  onClick={() => switchTab(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <section className="panel">
              {tab === "待复习"
                ? review
                : logs
                    .filter((x) => tab === "全部记录" || x.e.ref)
                    .map(({ s, e }, i) => {
                      const v = s.versions.find((x) => x.key === e.key)!,
                        l = v.lines.find((x) => x.id === e.line);
                      return (
                        <button
                          key={i}
                          className="song"
                          onClick={() => enter(v, l)}
                        >
                          <small>{date(e.date)}</small>
                          <span className="grow">
                            <strong>
                              {s.name}　{e.title}
                            </strong>
                            <small>
                              {v.label}　{l && clock(l.a)}　{e.note}　{e.ref}
                            </small>
                          </span>
                          <ChevronRight />
                        </button>
                      );
                    })}
              <p className="hint">
                在练习室记录自评与翻唱。数据只存在当前浏览器，请定期导出。
              </p>
            </section>
          </>
        )}
        {page === 3 && (
          <>
            <h2>
              <BookMarked />
              生词本
            </h2>
            <p className="hint">
              在练习室编辑句子，勾选「收入生词本」。点开原句复习读音与释义。
            </p>
            {lines
              .filter((x) => x.l.word)
              .map(({ s, v, l }) => (
                <details className="panel" key={v.key + l.id}>
                  <summary>
                    {l.jp || l.note}　
                    <small>
                      {s.name}　{clock(l.a)}
                    </small>
                  </summary>
                  <p>
                    {l.kana}　{l.zh}
                  </p>
                  <p>{l.grammar}</p>
                  <button className="link" onClick={() => enter(v, l)}>
                    回到歌曲 <ArrowRight />
                  </button>
                </details>
              ))}
          </>
        )}
        {page === 4 && active && (
          <Room
            position={position}
            key={room.key + room.at + room.line}
            {...active}
            start={room.at}
            line={room.line}
            change={change}
            enter={enter}
            show={show}
            back={() => go(1)}
          />
        )}
      </main>
      {modal === "import" ? (
        <Modal title="导入预览" close={close}>
          <p>
            新增 {incoming.length - conflicts.length} 首，冲突{" "}
            {conflicts.length} 首。覆盖将替换同编号歌曲的所有记录。
          </p>
          <button onClick={() => merge(false)}>只加新歌</button>
          {!!conflicts.length && (
            <button onClick={() => merge(true)}>导入并覆盖冲突</button>
          )}
          <p role="alert">{err}</p>
        </Modal>
      ) : (
        modal && (
          <Modal
            title={
              modal === "edit"
                ? "编辑歌曲"
                : modal === "version"
                  ? "添加视频版本"
                  : "添加歌曲"
            }
            close={close}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save(e.currentTarget);
              }}
            >
              {modal !== "edit" && (
                <label>
                  视频链接
                  <input
                    required
                    name="url"
                    placeholder="B 站或 YouTube 完整视频网址"
                  />
                </label>
              )}
              {modal !== "version" && (
                <label>
                  歌名
                  <input
                    required
                    name="name"
                    defaultValue={modal === "edit" ? active?.s.name : ""}
                  />
                </label>
              )}
              <label>
                版本与调号
                <input
                  name="label"
                  placeholder="伴奏、原唱、降调 -2…"
                  defaultValue={modal === "edit" ? active?.v.label : ""}
                />
              </label>
              {modal !== "version" &&
                (["author", "singer", "alias"] as const).map((n, i) => (
                  <label key={n}>
                    {["作者 / P 主", "演唱者", "别名 / 读音"][i]}
                    <input
                      name={n}
                      defaultValue={modal === "edit" ? active?.s[n] : ""}
                    />
                  </label>
                ))}
              <span role="alert">{err}</span>
              <button className="primary">
                <Check />
                保存
              </button>
            </form>
          </Modal>
        )
      )}
    </>
  );
}
const root = createRoot(document.getElementById("root")!);
load()
  .then((initial) => root.render(<App initial={initial} />))
  .catch(() =>
    root.render(
      <p style={{ color: "white" }}>
        曲库读取失败，请检查浏览器是否允许本地存储，然后刷新。原数据未覆盖。
      </p>,
    ),
  );
