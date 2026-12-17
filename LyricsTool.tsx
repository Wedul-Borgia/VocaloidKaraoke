import {
  candidate,
  rank,
  platformLyrics,
  mergePreview,
  protectedLine,
  parseYrc,
  enhanced,
  type Result,
} from "./enhanced.ts";
import { useEffect, useRef, useState } from "react";
import { Search, Download, Upload, Play, X } from "lucide-react";
import { clock, type Line } from "./model.ts";
import {
  download,
  generate,
  parseTimed,
  shift,
  searchLyrics,
} from "./lyrics.ts";
const sources = ["网易云音乐", "酷狗音乐", "LRCLIB"] as const;
type Source = (typeof sources)[number];
const sourceKey = "uta.lyrics.source";
function initialSource(): Source {
  try {
    const saved = localStorage.getItem(sourceKey);
    return sources.find((s) => s === saved) ?? sources[0];
  } catch {
    return sources[0];
  }
}
type Props = {
  name: string;
  lines: Line[];
  duration: number;
  jump: (t: number) => void;
  save: (rows: Line[]) => Promise<boolean>;
};
export function LyricsTool({ name, lines, duration, jump, save }: Props) {
  const [mode, tab] = useState(""),
    [q, query] = useState(name),
    [text, write] = useState(""),
    [start, begin] = useState("00:00"),
    [end, finish] = useState(""),
    [offset, adjust] = useState("0");
  const [source, setSource] = useState<Source>(initialSource),
    [onlyRich, filterRich] = useState(false),
    [onlyZh, filterZh] = useState(false);
  const [replace, setReplace] = useState(false);
  const [matches, setMatches] = useState<Result[]>([]),
    [rows, preview] = useState<Line[]>([]),
    [msg, say] = useState(""),
    [busy, loading] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function modeTo(next: string) {
    request.current?.abort();
    request.current = null;
    loading(false);
    tab(next);
    say("");
  }
  function show(data: Line[], comment = "") {
    setReplace(false);
    preview(data);
    adjust("0");
    modeTo("预览");
    say(comment);
  }
  function load(raw: string, d = 0) {
    const yrc = parseYrc(raw);
    const timed = yrc.length ? yrc : parseTimed(raw);
    if (timed.length) {
      show(timed);
      return;
    }
    write(raw);
    begin("00:00");
    finish(d || duration ? clock(d || duration, true) : "");
    modeTo("生成");
    say("纯文本没有时间戳，请核对起唱和结束时间。");
  }
  async function find() {
    if (!q.trim()) return;
    const token = new AbortController();
    request.current?.abort();
    request.current = token;
    const timer = setTimeout(() => token.abort(), 15000);
    loading(true);
    say("");
    setMatches([]);
    try {
      const raw =
        source === "LRCLIB"
          ? await searchLyrics(q, token.signal)
          : await platformLyrics(
              source === "酷狗音乐" ? "kugou" : "netease",
              q,
              token.signal,
            );
      if (request.current !== token) return;
      const items = raw
        .map((m) => candidate(m, source))
        .filter((x) => x.lines.length || x.plainLyrics)
        .sort((a, b) => rank(b) - rank(a));
      setMatches(items);
      if (!items.length)
        say(source + " 没有找到歌词。试试歌名加歌手，或手动切换来源。");
    } catch {
      if (request.current === token)
        say(
          source +
            (token.signal.aborted ? " 搜索超时" : " 暂不可用") +
            "，请重试或切换来源。",
        );
    } finally {
      clearTimeout(timer);
      if (request.current === token) loading(false);
    }
  }
  const visible = matches.filter(
    (m) => (!onlyRich || m.rich) && (!onlyZh || m.translated),
  );
  const draft = shift(rows, offset);
  const kept = lines.filter(protectedLine);
  const removed = lines.length - kept.length;
  const { fresh, merged, upgrades } = mergePreview(
    replace ? kept : lines,
    draft,
  );
  const translated = draft.filter((l) => l.zh);
  const linkQuery = encodeURIComponent(q.trim());
  return (
    <div className="lyricTool">
      <div className="tools">
        <button
          className={mode === "查找" ? "active" : ""}
          onClick={() => modeTo("查找")}
        >
          <Search />
          查找歌词
        </button>
        <button
          className={mode === "生成" ? "active" : ""}
          onClick={() => modeTo("生成")}
        >
          生成 LRC
        </button>
        <label className="btn">
          <Upload />
          导入
          <input
            hidden
            type="file"
            accept=".lrc,.txt,.yrc"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                try {
                  load(await f.text());
                } catch {
                  modeTo("生成");
                  say("读取文件失败，请重新选择。");
                }
            }}
          />
        </label>
        {lines.some((x) => x.jp.trim()) && (
          <button onClick={() => download(name, lines)}>
            <Download />
            导出当前 LRC
          </button>
        )}
      </div>
      {mode && (
        <div className="workbench">
          <div className="row">
            <strong>
              {mode === "预览"
                ? "时间轴预览"
                : mode === "查找"
                  ? "歌词搜索"
                  : "制作时间轴"}
            </strong>
            <button aria-label="关闭歌词工具" onClick={() => modeTo("")}>
              <X />
            </button>
          </div>
          {mode === "查找" && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void find();
                }}
              >
                <div className="lookup">
                  <input
                    maxLength={120}
                    aria-label="歌名或歌手"
                    value={q}
                    onChange={(e) => query(e.target.value)}
                    required
                  />
                  <button disabled={busy || !q.trim()} className="primary">
                    {busy ? "搜索中" : "搜索"}
                  </button>
                </div>
              </form>
              <div className="sourceFilters">
                <select
                  aria-label="歌词来源"
                  value={source}
                  disabled={busy}
                  onChange={(e) => {
                    const choice = e.target.value as Source;
                    setSource(choice);
                    try {
                      localStorage.setItem(sourceKey, choice);
                    } catch {
                      /* Browser storage may be disabled. */
                    }
                    setMatches([]);
                    say("");
                  }}
                >
                  {sources.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <button
                  aria-pressed={onlyRich}
                  className={onlyRich ? "active" : ""}
                  onClick={() => filterRich(!onlyRich)}
                >
                  仅增强 LRC
                </button>
                <button
                  aria-pressed={onlyZh}
                  className={onlyZh ? "active" : ""}
                  onClick={() => filterZh(!onlyZh)}
                >
                  有中文
                </button>
              </div>
              <small>
                搜索时只向{source}
                发送关键词。优先显示带逐字或逐词时间的增强 LRC。
              </small>
              {!!matches.length && (
                <small>
                  显示 {visible.length} / {matches.length} 条　增强{" "}
                  {matches.filter((m) => m.rich).length} 条
                </small>
              )}
              {!busy && !!matches.length && !visible.length && (
                <small>没有匹配的版本，请放宽筛选条件。</small>
              )}
              <div className="results">
                {visible.map((x) => (
                  <button
                    key={x.source + x.id}
                    className="song lyricMatch"
                    onClick={() =>
                      x.lines.length
                        ? show(x.lines)
                        : load(
                            x.plainLyrics || "",
                            Math.round(x.duration * 1000),
                          )
                    }
                  >
                    <span className="grow">
                      {x.trackName}
                      <small>
                        {x.artistName}　{clock(x.duration * 1000)}
                        {x.albumName && "　" + x.albumName}
                      </small>
                      <span className="matchInfo">
                        <small>
                          {x.source} #{x.id}
                        </small>
                        <span className={x.rich ? "tag" : "regularTag"}>
                          {x.rich
                            ? "增强 LRC"
                            : x.lines.length
                              ? "逐行 LRC"
                              : "纯文本"}
                        </span>
                        {x.translated && <span className="tag">中文翻译</span>}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              {linkQuery && (
                <div className="sourceLinks">
                  <small>去平台搜索</small>
                  <a
                    target="_blank"
                    rel="noreferrer"
                    href={"https://y.qq.com/n/ryqq/search?w=" + linkQuery}
                  >
                    QQ 音乐 ↗
                  </a>
                </div>
              )}
            </>
          )}
          {mode === "生成" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                try {
                  const yrc = parseYrc(text);
                  const data = yrc.length ? yrc : parseTimed(text);
                  if (data.length) show(data);
                  else
                    show(
                      generate(text, start, end || clock(duration, true)),
                      "按行均分的估算时间，请试听校准。",
                    );
                } catch (e) {
                  say((e as Error).message);
                }
              }}
            >
              <textarea
                aria-label="歌词文本"
                placeholder="每行一句，或粘贴带时间戳的 LRC"
                value={text}
                onChange={(e) => write(e.target.value)}
                required
              />
              <div className="pair">
                <label>
                  起唱时间
                  <input
                    value={start}
                    onChange={(e) => begin(e.target.value)}
                  />
                </label>
                <label>
                  结束时间
                  <input
                    placeholder={duration ? clock(duration, true) : "分:秒"}
                    value={end}
                    onChange={(e) => finish(e.target.value)}
                  />
                </label>
              </div>
              <small>
                纯文本按行均分时长，不识别人声。已有时间戳会直接沿用。
              </small>
              <button className="primary">生成预览</button>
            </form>
          )}
          {mode === "预览" && (
            <>
              <label>
                整体偏移（秒，提前填负数）
                <input
                  type="number"
                  step="0.1"
                  aria-label="偏移秒数"
                  value={offset}
                  onChange={(e) => adjust(e.target.value)}
                />
              </label>
              <div className="matchInfo">
                <span className="tag">
                  {draft.some(enhanced) ? "增强 LRC" : "逐行 LRC"}
                </span>
                <small>
                  中文翻译 {translated.length} / {draft.length} 句
                </small>
                {matches.length > 0 && (
                  <button className="link" onClick={() => modeTo("查找")}>
                    返回结果
                  </button>
                )}
              </div>
              <div className="results">
                {draft.map((x) => (
                  <button className="song" key={x.id} onClick={() => jump(x.a)}>
                    <Play />
                    <small>{clock(x.a, true)}</small>
                    <span className="grow">
                      {x.jp}
                      {x.zh && <small>{x.zh}</small>}
                    </span>
                  </button>
                ))}
              </div>
              {removed > 0 && (
                <label className="replaceLines">
                  <input
                    type="checkbox"
                    checked={replace}
                    onChange={(e) => setReplace(e.target.checked)}
                  />
                  替换 {removed} 句未编辑的旧歌词，保留笔记、译文和手动注音
                </label>
              )}
              <small>
                点句定位，播放请用左侧或上方播放器。可加入 {fresh.length}{" "}
                句，补充 {upgrades} 句，跳过{" "}
                {draft.length - fresh.length - upgrades} 个已有时间点，
                {rows.length - draft.length}{" "}
                句超出时间范围。下载包含全部有效预览行。
              </small>
              <div className="tools">
                <button
                  disabled={!draft.length}
                  onClick={() => download(name, draft)}
                >
                  <Download />
                  下载 LRC
                </button>
                {!!translated.length && (
                  <button
                    onClick={() =>
                      download(
                        name + "-中文",
                        translated.map((l) => ({
                          ...l,
                          jp: l.zh,
                          cues: undefined,
                        })),
                      )
                    }
                  >
                    下载中文 LRC
                  </button>
                )}
                <button
                  disabled={!fresh.length && !upgrades}
                  className="primary"
                  onClick={async () => {
                    if (
                      replace &&
                      !confirm(
                        "确定替换 " +
                          removed +
                          " 句旧歌词？保留 " +
                          kept.length +
                          " 句记录。",
                      )
                    )
                      return;
                    say("保存中…");
                    if (!(await save(merged))) {
                      say("保存失败，请导出备份。");
                      return;
                    }
                    modeTo("");
                    say(
                      "已加入 " +
                        fresh.length +
                        " 句歌词。" +
                        (upgrades ? "已补充 " + upgrades + " 句。" : ""),
                    );
                  }}
                >
                  加入当前版本
                </button>
              </div>
            </>
          )}
        </div>
      )}
      {msg && <p role="status">{msg}</p>}
    </div>
  );
}
