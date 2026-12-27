import { SearchField } from "../../components/Controls";
import { requestStudy } from "../../browser/api";
import { useState, useMemo, useLayoutEffect } from "react";
import {
  Pencil,
  Trash2,
  Plus,
  AudioLines,
  ChevronUp,
  ChevronDown,
  Headphones,
  X,
} from "lucide-react";
import { stamp } from "../../domain/lyrics/timeline.ts";
import { enhanced } from "../../domain/lyrics/enhanced.ts";
import { clock, type Line } from "../../domain/model.ts";
import type { Control } from "../player/player.tsx";

import {
  alternatives,
  mora,
  replaceRuby,
  type Block,
} from "../../domain/reading/ruby.ts";
import { kanji } from "../../domain/reading/reading-parts.ts";
import { glyphs, timings } from "../../domain/lyrics/karaoke.ts";
import { useProfile } from "../settings/ai-profile";

import { BeatEditor } from "./BeatEditor.tsx";

type Props = {
  action: (i: number, name: string) => void;
  list: { current: HTMLDivElement | null };
  index: number;
  bounds: number[];
  go: (i: number, more: boolean) => void;
  lines: Line[];
  rows: { line: Line; parts: Block[]; flags: string[] }[];
  loading: boolean;
  playingId?: string;
  locatePlaying: (i: number) => void;
  sample: (start: number, end: number) => void;
  focus: Line;
  range?: WordRange;
  select: (r?: WordRange) => void;
  controller: { current: Control | null };

  commit: (next: Line[], msg: string) => void;
};
const fold = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96))
    .replace(/\s/g, "");
const status = (b: Block, l: Line) =>
  b.source === "manual"
    ? "手动"
    : b.source === "file"
      ? "导入"
      : b.source === "ai"
        ? "AI"
        : l.kana
          ? "整句"
          : !b.reading
            ? "未注音"
            : alternatives.has(b.base)
              ? "多读音"
              : "自动";
export type WordRange = { id: string; start: number; end: number };

export function Proof({
  action,
  list,
  index,
  bounds,
  go,
  lines,
  focus,
  rows,
  loading,
  playingId,
  locatePlaying,
  sample,
  range,
  select,
  controller,
  commit,
}: Props) {
  const [filter, filterBy] = useState("全部"),
    [query, search] = useState("");
  const [follow, setFollow] = useState(false);
  useLayoutEffect(() => {
    setFollow(true);
  }, [focus.id, range]);
  function choose(l: Line, b: Pick<Block, "start" | "end">) {
    select({ id: l.id, start: b.start, end: b.end });
  }
  const catalog = useMemo(
    () =>
      rows.map(({ line, parts, flags }, i) => {
        const tags = new Set<string>();
        if (flags.length) tags.add("待检查");
        if (!line.zh.trim()) tags.add("缺少翻译");
        if (!enhanced(line)) tags.add("缺少逐字时间");
        if (flags.includes("重叠")) tags.add("时间重叠");
        for (const b of parts)
          if (kanji.test(b.base) || b.source) tags.add(status(b, line));
        const reading = parts.map((b) => b.reading || b.base).join("");
        return {
          line,
          parts,
          flags,
          i,
          tags,
          text: fold([line.jp, reading, line.kana, line.zh].join("|")),
        };
      }),
    [rows],
  );
  const needle = fold(query.trim());
  const options = [
    "全部",
    "待检查",
    "未注音",
    "多读音",
    "手动",
    "导入",
    "自动",
    "整句",
    "缺少翻译",
    "时间重叠",
    "缺少逐字时间",
  ];
  const results = useMemo(
    () => catalog.filter((item) => item.text.includes(needle)),
    [catalog, needle],
  );
  const counts = useMemo(() => {
    const map = new Map<string, number>([["全部", results.length]]);
    for (const item of results)
      for (const tag of item.tags) map.set(tag, (map.get(tag) ?? 0) + 1);
    return map;
  }, [results]);
  const visible = useMemo(
    () => results.filter((item) => filter === "全部" || item.tags.has(filter)),
    [results, filter],
  );
  const filtered = !!needle || filter !== "全部";
  const position = visible.findIndex((item) => item.i === index);
  const playingIndex = catalog.findIndex((item) => item.line.id === playingId);
  function jumpMatch(back: boolean) {
    if (!visible.length) return;
    const match = back
      ? (visible.findLast((item) => item.i < index) ??
        visible[visible.length - 1])
      : (visible.find((item) => item.i > index) ?? visible[0]);
    setFollow(true);
    go(match.i, false);
  }
  const pinned = follow && !visible.includes(catalog[index]);
  useLayoutEffect(() => {
    const view = list.current;
    const node = view?.querySelector<HTMLElement>(".selected");
    if (!view || !node) return;
    function center(view: HTMLDivElement, node: HTMLElement) {
      view.scrollTop =
        node.offsetTop -
        Math.max(0, (view.clientHeight - node.offsetHeight) / 2);
    }
    center(view, node);
    const resize = new ResizeObserver(() => center(view, node));
    resize.observe(view);
    resize.observe(node);
    return () => resize.disconnect();
  }, [index, range, loading, pinned, filter, needle]);
  const row = rows.find(
    (r) => r.line.id === range?.id && range.end <= r.line.jp.length,
  );
  const base = row && range ? row.line.jp.slice(range.start, range.end) : "";
  const selected = row?.parts.find(
    (b) => b.start === range?.start && b.end === range?.end,
  );
  function matches(line: Line, parts: Block[]) {
    if (!range) return [];
    const targets = line.kana
      ? []
      : parts.filter(
          (b) =>
            !b.source &&
            b.base === base &&
            (line.id !== range.id ||
              b.end <= range.start ||
              b.start >= range.end),
        );
    return line.id === range.id ? [range, ...targets] : targets;
  }
  function apply(reading?: string, all = false, beats?: number[]) {
    if (!range || !row) return;
    const byId = new Map(rows.map((r) => [r.line.id, r.parts]));
    let count = 0;
    const next = lines.map((l) => {
      const targets = all
        ? matches(l, byId.get(l.id) ?? [])
        : l === row.line
          ? [range]
          : [];
      for (const { start, end } of targets) {
        l = replaceRuby(
          l,
          start,
          end,
          reading === undefined
            ? undefined
            : {
                start,
                end,
                reading,
                source: "manual",
                beats:
                  beats && l.id === range.id && start === range.start
                    ? beats
                    : undefined,
              },
        );
        count++;
      }
      return l;
    });
    commit(next, "已更新 " + count + " 处");
  }
  return (
    <div className="proof">
      <div
        className="cueSearch"
        onKeyDown={(e) => {
          if (
            e.key !== "Enter" ||
            e.nativeEvent.isComposing ||
            !(e.target instanceof HTMLInputElement)
          )
            return;
          e.preventDefault();
          jumpMatch(e.shiftKey);
        }}
      >
        <SearchField
          label="搜索歌词或读音"
          placeholder="搜索原文、假名或中文"
          value={query}
          onChange={(value) => {
            setFollow(false);
            search(value);
          }}
        />
        <select
          aria-label="检查项目"
          value={filter}
          onChange={(e) => {
            setFollow(false);
            filterBy(e.target.value);
          }}
        >
          {options.map((f) => (
            <option key={f} value={f}>
              {f === "未注音" ? "缺注音" : f === "手动" ? "手动校正" : f} ·{" "}
              {counts.get(f) ?? 0}{" "}
            </option>
          ))}
        </select>
      </div>
      <div className="cueFilters">
        {filtered ? (
          <>
            <button
              onClick={() => {
                filterBy("全部");
                search("");
                setFollow(true);
              }}
            >
              清除筛选
            </button>
            <span className="matchCount" role="status">
              {position < 0
                ? visible.length + " 句匹配"
                : position + 1 + " / " + visible.length}
            </span>
            <button
              aria-label="上一个匹配"
              title="上一个匹配 · Shift+Enter"
              disabled={!visible.length}
              onClick={() => jumpMatch(true)}
            >
              <ChevronUp />
            </button>
            <button
              aria-label="下一个匹配"
              title="下一个匹配 · Enter"
              disabled={!visible.length}
              onClick={() => jumpMatch(false)}
            >
              <ChevronDown />
            </button>
          </>
        ) : (
          <>
            {options.slice(0, 4).map((f) => (
              <button
                key={f}
                className={filter === f ? "active" : ""}
                aria-pressed={filter === f}
                onClick={() => {
                  setFollow(false);
                  filterBy(filter === f ? "全部" : f);
                }}
              >
                {f === "未注音" ? "缺注音" : f}{" "}
                <span>{counts.get(f) ?? 0} </span>
              </button>
            ))}
          </>
        )}
        <button
          className="locatePlaying"
          aria-label="定位播放句"
          title="定位播放句，保持播放进度"
          disabled={playingIndex < 0}
          onClick={() => {
            setFollow(true);
            locatePlaying(playingIndex);
            if (playingIndex === index)
              list.current
                ?.querySelector(".selected")
                ?.scrollIntoView({ block: "nearest" });
          }}
        >
          <AudioLines />
          <span>播放句</span>
        </button>
      </div>
      <div
        className="cueList"
        ref={list}
        aria-label="歌词列表"
        onClick={(e) => {
          const el = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-line]",
          );
          if (!el) return;
          const i = Number(el.dataset.line);
          const op = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-action]",
          );
          if (op) {
            action(i, op.dataset.action!);
            return;
          }
          const { line, parts } = rows[i];
          const part = (e.target as HTMLElement).closest<HTMLElement>(
            "[data-part]",
          );
          const b = part && parts[Number(part.dataset.part)];
          if (e.shiftKey && b && range?.id === line.id) {
            choose(line, {
              start: Math.min(range.start, b.start),
              end: Math.max(range.end, b.end),
            });
          } else if (b && !e.shiftKey && (kanji.test(b.base) || b.source))
            choose(line, b);
          else go(i, e.shiftKey);
        }}
      >
        {useMemo(
          () =>
            (pinned ? [catalog[index], ...visible] : visible).map(
              ({ i, line, flags, parts }) => (
                <div
                  key={line.id}
                  data-line={i}
                  data-playing={line.id === playingId || undefined}
                  className={
                    "cueRow " +
                    (index === i ? "selected " : "") +
                    (i >= bounds[0] && i <= bounds[1] ? "inRange" : "")
                  }
                >
                  <button
                    className="cueTime"
                    title={line.jp}
                    aria-label={"定位 " + line.jp}
                    aria-current={index === i ? "true" : undefined}
                  >
                    <time>{stamp(line.a)}</time>
                    {line.id === playingId && (
                      <AudioLines aria-label="播放位置" />
                    )}
                  </button>
                  <div className="cueText">
                    <div className="cueWords" lang="ja">
                      {parts.map((b, n) => {
                        const active =
                          range?.id === line.id &&
                          b.start < range.end &&
                          b.end > range.start;
                        if (!kanji.test(b.base) && !b.source)
                          return (
                            <span
                              data-part={n}
                              key={b.start}
                              className={active ? "marked" : ""}
                            >
                              {b.base}
                            </span>
                          );
                        const label = status(b, line);
                        return (
                          <button
                            key={b.start}
                            data-part={n}
                            data-kind={label}
                            className={active ? "marked" : ""}
                            aria-label={"校对 " + b.base}
                            title={
                              label +
                              " · " +
                              (b.reading ||
                                (b.source ? "不注音" : "点击补充读音"))
                            }
                          >
                            <ruby>
                              {b.base}
                              <rt>{b.reading || (b.source ? "" : "?")}</rt>
                            </ruby>
                          </button>
                        );
                      })}
                    </div>
                    {line.zh && (
                      <span className="cueTranslation" title={line.zh}>
                        {line.zh}
                      </span>
                    )}
                  </div>
                  {(flags.length > 0 || (pinned && index === i)) && (
                    <em>
                      {[
                        ...(pinned && index === i ? ["筛选外"] : []),
                        ...flags,
                      ].join(" · ")}
                    </em>
                  )}
                  <div className="cueActions">
                    <button
                      data-action="插入"
                      aria-label="插入歌词"
                      title="在此句前后插入"
                    >
                      <Plus />
                    </button>
                    <button
                      data-action="编辑"
                      aria-label="编辑本句"
                      title="编辑本句 / KTV 分行"
                    >
                      <Pencil />
                    </button>
                    <button
                      data-action="删除"
                      aria-label="删除本句"
                      title="删除本句"
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ),
            ),
          [
            pinned,
            catalog,
            index,
            visible,
            bounds[0],
            bounds[1],
            range,
            playingId,
          ],
        )}
        {!visible.length && !loading && !pinned && (
          <small>没有匹配的歌词，请调整搜索或筛选条件。</small>
        )}
      </div>
      {loading && <small>正在分析注音…</small>}
      {row && range ? (
        <Editor
          key={JSON.stringify([
            range,
            row.line.jp,
            row.line.ruby,
            selected?.reading,
          ])}
          {...{ range, base, selected, apply, controller, sample }}
          line={row.line}
          parts={row.parts}
          pick={(start, end) => choose(row.line, { start, end })}
          count={rows.reduce((n, r) => n + matches(r.line, r.parts).length, 0)}
          close={() => select(undefined)}
        />
      ) : null}
    </div>
  );
}

function Editor({
  line,
  parts,
  base,
  selected,
  range,
  count,
  pick,
  apply,
  close,
  sample,
  controller,
}: {
  line: Line;
  parts: Block[];
  base: string;
  selected?: Block;
  range: WordRange;
  count: number;
  pick: (s: number, e: number) => void;
  apply: (r?: string, all?: boolean, beats?: number[]) => void;
  close: () => void;
  sample: Props["sample"];
  controller: Props["controller"];
}) {
  const [sound, set] = useState(selected?.reading ?? "");
  const [beats, mark] = useState(selected?.beats);
  const [answer, reply] = useState("");
  const [config] = useProfile("DeepSeek");
  const profile = config.key ? { ...config, provider: "DeepSeek" } : null;
  const { start, end } = range;
  let offset = 0;
  const letters = glyphs(line.jp).map((c) => ({
    c,
    a: offset,
    b: (offset += c.length),
  }));
  const first = letters.findIndex((x) => x.a === start),
    last = letters.findIndex((x) => x.b === end);
  const edges = timings(parts, line, controller.current?.duration() ?? 0);
  const length = Math.round(edges[last + 1] - edges[first]);
  const reading = sound
    .trim()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
  function change(s: string) {
    set(s);
    mark(undefined);
  }
  const valid = /^[ぁ-ゖー]+$/.test(reading);
  async function review() {
    if (!profile) return;
    reply("校对中…");
    try {
      const res = await requestStudy({
        ...profile,
        lines: [line.jp],
        target: base,
        offset: start,
        review: true,
      });
      const data = await res.json();
      if (!res.ok) throw Error();
      reply(data.items[0].reading);
    } catch {
      reply("校对失败，请检查顶部设置里的 DeepSeek 密钥。");
    }
  }
  return (
    <section className="rubyEditor" aria-label="读音校对">
      <div className="rubyHeading">
        <strong>
          {clock(line.a)} · {base}
        </strong>
        <small>{selected ? status(selected, line) : "自选范围"}</small>
        <button
          aria-label="试听选词"
          title="试听所选原唱片段"
          disabled={length <= 0}
          onClick={() =>
            sample(
              line.a + Math.round(edges[first]),
              line.a + Math.round(edges[last + 1]),
            )
          }
        >
          <Headphones /> 试听
        </button>
        <button aria-label="关闭" title="关闭读音校对" onClick={close}>
          <X />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) apply(reading, false, beats);
        }}
      >
        <input
          aria-label="平假名读音"
          placeholder="输入平假名"
          value={sound}
          onChange={(e) => change(e.target.value)}
        />
        <button className="primary" disabled={!valid}>
          保存本处
        </button>
      </form>
      <div className="tools">
        {alternatives.get(base)?.map((s) => (
          <button
            key={s}
            className={s === reading ? "active" : ""}
            onClick={() => change(s)}
          >
            {s}
          </button>
        ))}
        <button onClick={() => apply("")}>不注音</button>
        <button
          disabled={!line.ruby?.some((r) => r.end > start && r.start < end)}
          onClick={() => apply()}
        >
          恢复默认
        </button>
      </div>
      <div className="letters">
        {letters.map(({ c, a, b }) => (
          <button
            key={a}
            title="点选单字，按住 Shift 扩选"
            className={a >= start && b <= end ? "active" : ""}
            onClick={(e) =>
              e.shiftKey
                ? pick(Math.min(a, start), Math.max(b, end))
                : pick(a, b)
            }
          >
            {c === " " ? "␣" : c}
          </button>
        ))}
      </div>
      <div className="tools">
        <small>选择注音范围</small>
        <button
          disabled={!first}
          onClick={() => pick(letters[first - 1].a, end)}
        >
          向左合并
        </button>
        <button
          disabled={last === letters.length - 1}
          onClick={() => pick(start, letters[last + 1].b)}
        >
          向右合并
        </button>
      </div>
      {line.ruby?.some(
        (r) =>
          r.end > start &&
          r.start < end &&
          (r.start !== start || r.end !== end),
      ) && <small>保存将替换与所选范围重叠的注音。</small>}
      {count > 1 && (
        <button
          disabled={!valid}
          title="仅当前版本，跳过其他手动、整句及文件注音"
          onClick={() => apply(reading, true, beats)}
        >
          应用到本版同词 · {count} 处
        </button>
      )}
      {valid && mora(reading).length > 1 && length > mora(reading).length && (
        <BeatEditor
          key={reading}
          {...{ controller, length, reading, beats, mark }}
          start={line.a + Math.round(edges[first])}
        />
      )}
      {profile && (
        <details>
          <summary>AI 校对 · {profile.provider}</summary>
          <small>
            仅发送本句、选词及位置给 {profile.provider}，可能产生费用。
          </small>
          <button disabled={answer === "校对中…"} onClick={review}>
            发送本句
          </button>
          {/^[ぁ-ゖー]+$/.test(answer) ? (
            <button onClick={() => change(answer)}>采用 {answer}</button>
          ) : (
            <small>{answer}</small>
          )}
        </details>
      )}
    </section>
  );
}
