import { useConfirm } from "@/components/ui/confirm";
import { download } from "../../browser/download";
import { searchLyrics, platformLyrics } from "../../browser/lyric-search";
import {
  candidate,
  rank,
  mergePreview,
  replaceLyrics,
  parseYrc,
  enhanced,
  type Result,
} from "../../domain/lyrics/enhanced.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Furigana } from "../reading/Furigana.tsx";
import { Search, Download, Upload, Play, X, ListMusic } from "lucide-react";
import { clock, type Line } from "../../domain/model.ts";
import { generate, parseTimed, shift } from "../../domain/lyrics/lyrics.ts";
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
export type LyricSeed = { text: string; end: number };
type Props = {
  editor?: { seed?: LyricSeed; position: number; ruby?: () => void };
  onPlain?: (seed: LyricSeed) => void;
  name: string;
  lines: Line[];
  duration: number;
  jump: (t: number) => void;
  save: (rows: Line[]) => Promise<boolean>;
};
export function LyricsTool({
  name,
  lines,
  duration,
  jump,
  save,
  editor,
  onPlain,
}: Props) {
  const ask = useConfirm();

  const seed = editor?.seed;
  const [mode, tab] = useState(seed ? "生成" : ""),
    [q, query] = useState(name),
    [text, write] = useState(seed?.text ?? ""),
    [start, begin] = useState("00:00"),
    [end, finish] = useState(seed?.end ? clock(seed.end, true) : ""),
    [offset, adjust] = useState("0");
  const [source, setSource] = useState<Source>(initialSource),
    [onlyRich, filterRich] = useState(false),
    [onlyZh, filterZh] = useState(false);
  const [replace, setReplace] = useState(true);
  const [matches, setMatches] = useState<Result[]>([]),
    [rows, preview] = useState<Line[]>([]),
    [msg, say] = useState(""),
    [busy, loading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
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
    setReplace(true);
    preview(data);
    adjust("0");
    modeTo("预览");
    say(comment);
  }
  function load(raw: string, d = 0) {
    const yrc = parseYrc(raw);
    const timed = yrc.length ? yrc : parseTimed(raw);
    if (timed.length) {
      const n = timed.reduce((n, l) => n + (l.ruby?.length ?? 0), 0);
      show(timed, n ? "已识别 " + n + " 处 Ruby 注音" : "");
      return;
    }
    if (onPlain) return onPlain({ text: raw, end: d || duration });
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
  const draft = useMemo(() => shift(rows, offset), [rows, offset]);
  const {
    fresh,
    merged: appended,
    upgrades,
  } = useMemo(() => mergePreview(lines, draft), [lines, draft]);
  const {
    merged: replacement,
    previous,
    lost,
  } = useMemo(() => replaceLyrics(lines, draft), [lines, draft]);
  const merged = replace ? replacement : appended;
  const count = replace ? draft.length : fresh.length;
  const translated = draft.filter((l) => l.zh);
  const lyrics = lines.filter((l) => l.jp.trim());
  const translations = lyrics.filter((l) => l.zh.trim());
  function downloadChinese(source: Line[]) {
    download(
      name + "-中文",
      source.map((l) => ({ ...l, jp: l.zh, cues: undefined })),
    );
  }
  const linkQuery = encodeURIComponent(q.trim());
  return (
    <div className="lyricTool">
      <div className="lyricActions" role="group" aria-label="歌词工具">
        {editor && (
          <button
            aria-expanded={mode === "生成"}
            onClick={() => modeTo(mode === "生成" ? "" : "生成")}
          >
            <ListMusic />
            生成 LRC
          </button>
        )}
        <button
          aria-expanded={mode === "查找"}
          onClick={() => modeTo(mode === "查找" ? "" : "查找")}
        >
          <Search />
          查找歌词
        </button>
        <button onClick={() => file.current?.click()}>
          <Upload />
          导入 LRC
        </button>
        <input
          ref={file}
          hidden
          type="file"
          accept=".lrc,.kra,.txt,.yrc"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const raw = await f.text();
              if (!raw.trim()) {
                say("文件内容为空，请重新选择。");
                return;
              }
              load(raw);
            } catch {
              say("读取文件失败，请重新选择。");
            }
          }}
        />
        <button
          disabled={!lyrics.length}
          aria-expanded={mode === "导出"}
          onClick={() => modeTo(mode === "导出" ? "" : "导出")}
        >
          <Download />
          导出 LRC
        </button>
      </div>
      {mode && (
        <div className="workbench">
          <div className="row">
            <strong>
              {mode === "预览"
                ? "时间轴预览"
                : mode === "查找"
                  ? "歌词搜索"
                  : mode === "导出"
                    ? "导出当前版本"
                    : "制作时间轴"}
            </strong>
            <button aria-label="关闭歌词工具" onClick={() => modeTo("")}>
              <X />
            </button>
          </div>
          {mode === "导出" && (
            <>
              <div className="lyricExports">
                <button
                  aria-label="原文 LRC"
                  onClick={() => download(name, lines)}
                >
                  <Download />
                  原文 LRC<small>{lyrics.length} 句</small>
                </button>
                {!!translations.length && (
                  <button
                    aria-label="中文 LRC"
                    onClick={() => downloadChinese(translations)}
                  >
                    <Download />
                    中文 LRC<small>{translations.length} 句</small>
                  </button>
                )}
                {editor && (
                  <button
                    aria-label="导出 Ruby"
                    disabled={!editor.ruby}
                    onClick={editor.ruby}
                  >
                    <Download />
                    导出 Ruby<small>注音与分拍</small>
                  </button>
                )}
              </div>
              <small>
                原文保留已有逐字时间。
                {editor
                  ? "需要假名请选 Ruby。"
                  : "可在编辑模式导出带注音的 Ruby。"}
              </small>
            </>
          )}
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
          {editor && mode === "生成" && (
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
              <div className="pair lyricTimes">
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
              <div className="lyricTimes pair">
                <button
                  type="button"
                  onClick={() => begin(clock(editor.position, true))}
                >
                  当前进度设为起点
                </button>
                <button
                  type="button"
                  onClick={() => finish(clock(editor.position, true))}
                >
                  当前进度设为终点
                </button>
              </div>
              <small>
                纯文本按行均分时长，加入后可用时间轴校准。已有时间戳会直接沿用。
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
                      {x.ruby?.length ? (
                        <Furigana text={x.jp} ruby={x.ruby} />
                      ) : (
                        x.jp
                      )}
                      {x.zh && <small>{x.zh}</small>}
                    </span>
                  </button>
                ))}
              </div>
              {previous > 0 && (
                <label className="replaceLines">
                  <input
                    type="checkbox"
                    checked={replace}
                    onChange={(e) => setReplace(e.target.checked)}
                  />
                  覆盖当前版本的旧歌词（{previous} 句）
                </label>
              )}
              <small>
                {replace ? (
                  <>
                    将使用本次的 {draft.length} 句歌词。
                    {previous > 0 &&
                      "保留原文匹配的学习记录和独立时间点。取消勾选可追加。"}
                    {lost > 0 && (
                      <strong className="pink">
                        有 {lost} 句的个人记录无法匹配，覆盖后会移除。
                      </strong>
                    )}
                  </>
                ) : (
                  <>
                    追加 {fresh.length} 句，补充 {upgrades}{" "}
                    句。时间不同的同一句会重复。
                  </>
                )}
                {rows.length > draft.length && (
                  <>{rows.length - draft.length} 句超出时间范围。</>
                )}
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
                  <button onClick={() => downloadChinese(translated)}>
                    下载中文 LRC
                  </button>
                )}
                <button
                  disabled={
                    !draft.length || (!replace && !fresh.length && !upgrades)
                  }
                  className="primary"
                  onClick={async () => {
                    if (
                      replace &&
                      lost > 0 &&
                      !(await ask(
                        "覆盖当前歌词",
                        "确认覆盖",
                        "有 " +
                          lost +
                          " 句带笔记、自评、生词或校音的旧歌词无法匹配，覆盖会移除这些行。确定继续？",
                      ))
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
                        count +
                        " 句歌词。" +
                        (replace && previous
                          ? "已覆盖旧歌词。"
                          : upgrades
                            ? "已补充 " + upgrades + " 句。"
                            : ""),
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
