import { useEffect, useMemo, useState, useRef } from "react";
import {
  AudioLines,
  Heart,
  Trophy,
  Pencil,
  Download,
  Search,
  Trash2,
  ListChecks,
  Files,
} from "lucide-react";
import { Modal } from "../../components/Modal";
import { useConfirm } from "@/components/ui/confirm";
import { changeTakes, recordings } from "../../browser/takes";
import { bytes, archiveDay, clipLines, sameRange } from "../../domain/archive";
import { clock } from "../../domain/model";
import type { Take } from "../../domain/recording";
import type { Song, Version } from "../../domain/types";
import { ArchivePlayer, Growth, stampTake } from "./ArchivePlayer";
import "./studio.css";
import "./archive.css";

type Props = {
  close: () => void;
  songs?: Song[];
  scope?: {
    song: string;
    v: Version;
    active?: string;
    dirty?: boolean;
    sync: (rows: Take[]) => void;
    load: (t: Take) => void;
  };
};
function exportWav(t: Take, song: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(t.audio);
  a.download = [song, t.title || t.label, t.created].join("-") + ".wav";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
function when(t: Take) {
  return clock(t.range.a, true) + " – " + clock(t.range.b, true);
}
export default function RecordingArchive({ songs, scope, close }: Props) {
  const ask = useConfirm();
  const [all, setAll] = useState<Take[]>();
  const [error, report] = useState("");
  const [busy, setBusy] = useState(false);
  const [id, select] = useState(scope?.active ?? "");
  const [query, search] = useState(""),
    [date, day] = useState(""),
    [song, setSong] = useState(""),
    [filter, choose] = useState("");
  const [segment, setSegment] = useState<Take>();
  const [line, setLine] = useState<{
    version: string;
    id: string;
    text: string;
  }>();
  const [batch, setBatch] = useState<string[]>();
  const [editing, edit] = useState(false);
  const [page, size] = useState(40);
  const details = useRef<HTMLDivElement>(null);
  const version = scope?.v.key;
  useEffect(() => {
    let alive = true;
    recordings(version).then(
      (rows) => {
        if (alive) setAll(rows);
      },
      () => {
        if (alive) report("无法打开本机录音库，请检查浏览器存储权限。");
      },
    );
    return () => {
      alive = false;
    };
  }, [version]);
  const entries = useMemo(() => {
    const catalog = new Map<
      string,
      { key: string; song: string; v: Version }
    >();
    for (const s of songs ?? [])
      for (const v of s.versions)
        catalog.set(v.key, { key: s.id, song: s.name, v });
    if (scope) catalog.set(scope.v.key, { ...scope, key: scope.v.key });
    return (all ?? []).map((t) => {
      const info = catalog.get(t.version);
      const name = info?.song ?? t.origin?.song ?? "未关联歌曲";
      const label = info?.v.label ?? t.origin?.version ?? "本机录音";
      const lines = clipLines(t, info?.v);
      const lyric = lines[0]?.jp || t.origin?.line || "";
      const match = [
        name,
        label,
        t.title,
        t.note,
        t.label,
        lyric,
        when(t),
        ...lines.map((l) => l.jp + " " + l.zh),
      ]
        .join(" ")
        .toLowerCase();
      return {
        t,
        key: info?.key ?? t.version,
        name,
        label,
        lyric,
        match,
        lines,
      };
    });
  }, [songs, scope, all]);
  const options = new Map(entries.map((e) => [e.key, e.name]));
  const text = query.trim().toLowerCase();
  const rows = entries.filter(
    (e) =>
      (!song || e.key === song) &&
      (!date || archiveDay(e.t.created) === date) &&
      (!text || e.match.includes(text)) &&
      (!filter || (filter === "best" ? e.t.best : e.t.favorite)) &&
      (!line ||
        (line.version === e.t.version &&
          e.lines.some((l) => l.id === line.id))) &&
      (!segment || sameRange(e.t, segment)),
  );
  const chosen = rows.find((e) => e.t.id === id) ?? rows[0];
  const t = chosen?.t;
  const protectedTake = (item: Take) =>
    scope?.dirty && scope.active === item.id;
  const sum = (list: Take[]) => list.reduce((n, t) => n + t.audio.size, 0);
  function reset() {
    search("");
    setSong("");
    choose("");
    day("");
    setSegment(undefined);
    setLine(undefined);
    resetList();
  }
  function filterLine(key: string) {
    const l = chosen?.lines.find((l) => l.id === key);
    if (!l || !t) return;
    reset();
    select(t.id);
    setLine({ version: t.version, id: l.id, text: l.jp });
  }
  function resetList() {
    if (batch) setBatch([]);
    size(40);
  }
  function chooseTake(t: Take) {
    select(t.id);
    if (window.matchMedia("(max-width:740px)").matches)
      details.current?.scrollIntoView({ block: "start" });
  }
  async function change(
    ids: string[],
    patch: Parameters<typeof changeTakes>[1],
  ) {
    if (busy || !ids.length) return;
    if (!patch) {
      const targets = entries.filter((e) => ids.includes(e.t.id));
      const special = targets.filter((e) => e.t.best || e.t.favorite).length;
      if (
        !(await ask(
          "删除选中的 " + ids.length + " 份录音？",
          "确认删除",
          "将删除本机音频、备注、标记和校准，共 " +
            bytes(sum(targets.map((e) => e.t))) +
            "。" +
            (special ? "含 " + special + " 份收藏或个人最佳。" : "") +
            "删除后无法撤销。",
        ))
      )
        return;
    }
    setBusy(true);
    report("");
    try {
      await changeTakes(ids, patch);
      const updated = await recordings(version);
      setAll(updated);
      scope?.sync(updated);
      edit(false);
      setBatch(undefined);
      if (
        song &&
        !updated.some((t) => entries.find((e) => e.t.id === t.id)?.key === song)
      )
        setSong("");
    } catch {
      report("未能更新录音档案，请检查本机存储后重新打开。");
    } finally {
      setBusy(false);
    }
  }
  const selectable = rows.filter((e) => !protectedTake(e.t));
  return (
    <Modal
      className="recordArchive"
      title="录音档案"
      icon={AudioLines}
      closeLabel="关闭录音档案"
      close={() => {
        if (!busy) close();
      }}
    >
      {error && <p role="alert">{error}</p>}
      {!all ? (
        !error && <p role="status">正在打开本机录音…</p>
      ) : (
        <>
          <div className="archiveTop">
            <span>
              {scope ? scope.song + " · " + scope.v.label : "全部歌曲"}　
              <strong>{all.length} 份</strong> · WAV {bytes(sum(all))}
            </span>
            <button
              disabled={!all.length || busy}
              aria-pressed={!!batch}
              onClick={() => setBatch(batch ? undefined : [])}
            >
              <ListChecks />
              {batch ? "完成管理" : "批量管理"}
            </button>
          </div>
          {!all.length ? (
            <div className="archiveEmpty">
              <AudioLines />
              <strong>还没有保存的录音</strong>
              <p>
                在练歌模式打开「录音对照」，录完点「保存录音」即可在这里回听。
              </p>
            </div>
          ) : (
            <>
              <div className="archiveFilters">
                <label>
                  <Search />
                  <input
                    type="search"
                    aria-label="搜索录音"
                    placeholder="搜歌词、名称、备注"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      resetList();
                    }}
                  />
                </label>
                {!scope && (
                  <select
                    aria-label="录音所属歌曲"
                    value={song}
                    onChange={(e) => {
                      setSong(e.target.value);
                      setSegment(undefined);
                      setLine(undefined);
                      resetList();
                    }}
                  >
                    <option value="">全部歌曲</option>
                    {[...options].map(([id, name]) => (
                      <option value={id} key={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  aria-label="录音日期"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    day(e.target.value);
                    resetList();
                  }}
                />
                <select
                  aria-label="录音筛选"
                  value={filter}
                  onChange={(e) => {
                    choose(e.target.value);
                    resetList();
                  }}
                >
                  <option value="">全部录音</option>
                  <option value="favorite">已收藏</option>
                  <option value="best">个人最佳</option>
                </select>
                <button onClick={reset}>清除筛选</button>
              </div>
              {line && (
                <button
                  className="archiveSegment"
                  onClick={() => {
                    setLine(undefined);
                    resetList();
                  }}
                >
                  同句 · {line.text}　×
                </button>
              )}
              {segment && (
                <button
                  className="archiveSegment"
                  onClick={() => {
                    setSegment(undefined);
                    resetList();
                  }}
                >
                  同段 · {when(segment)}　×
                </button>
              )}
              {batch && (
                <div className="archiveBatch">
                  <button
                    disabled={!selectable.length || busy}
                    onClick={() =>
                      setBatch(
                        batch.length === selectable.length
                          ? []
                          : selectable.map((e) => e.t.id),
                      )
                    }
                  >
                    {batch.length && batch.length === selectable.length
                      ? "取消全选"
                      : "全选筛选结果"}
                  </button>
                  <small>
                    已选 {batch.length} 份 ·{" "}
                    {bytes(
                      sum(
                        rows
                          .map((e) => e.t)
                          .filter((t) => batch.includes(t.id)),
                      ),
                    )}
                  </small>
                  <button
                    disabled={!batch.length || busy}
                    onClick={() => change(batch, { favorite: true })}
                  >
                    批量收藏
                  </button>
                  <button
                    disabled={!batch.length || busy}
                    onClick={() => change(batch, { favorite: false })}
                  >
                    取消收藏
                  </button>
                  <button
                    disabled={!batch.length || busy}
                    className="archiveDanger"
                    onClick={() => change(batch, null)}
                  >
                    <Trash2 />
                    删除所选
                  </button>
                </div>
              )}
              {!chosen || !t ? (
                <div className="archiveEmpty">
                  <strong>没有匹配的录音</strong>
                  <button onClick={reset}>查看全部</button>
                </div>
              ) : (
                <div className="archiveGrid">
                  <div className="archiveCollection">
                    <div className="archiveCaption">
                      <strong>{rows.length} 份录音</strong>
                      <small>按录制时间倒序</small>
                    </div>
                    <div className="archiveList">
                      {rows
                        .slice(0, page)
                        .map(({ t: row, name, lyric, label }) => (
                          <div key={row.id} data-current={t.id === row.id}>
                            {batch && (
                              <input
                                type="checkbox"
                                aria-label={
                                  "选择 " +
                                  (row.title || row.label) +
                                  " " +
                                  stampTake(row)
                                }
                                disabled={busy || protectedTake(row)}
                                checked={batch.includes(row.id)}
                                onChange={(e) =>
                                  setBatch(
                                    e.target.checked
                                      ? [...batch, row.id]
                                      : batch.filter((id) => id !== row.id),
                                  )
                                }
                              />
                            )}
                            <button
                              aria-pressed={row.id === t.id}
                              onClick={() => chooseTake(row)}
                            >
                              <span>
                                <strong>{row.title || name}</strong>
                                {row.favorite && <Heart aria-label="已收藏" />}
                                {row.best && <Trophy aria-label="个人最佳" />}
                              </span>
                              <span>
                                {row.title ? name + " · " : ""}
                                {lyric || label}
                              </span>
                              <small>
                                {archiveDay(row.created).slice(5)}{" "}
                                {new Date(row.created).toLocaleTimeString(
                                  "zh-CN",
                                  { hour12: false },
                                )}
                                　{row.label} · {clock(row.range.a)}–
                                {clock(row.range.b)}
                              </small>
                            </button>
                          </div>
                        ))}
                      {rows.length > page && (
                        <button onClick={() => size((n) => n + 40)}>
                          加载更多
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="archiveDetails" ref={details} key={t.id}>
                    <div className="archiveHeading">
                      <div>
                        <small>
                          {chosen.name} · {chosen.label}
                        </small>
                        <h3>{t.title || chosen.lyric || t.label}</h3>
                        {t.title && chosen.lyric && (
                          <p lang="ja">{chosen.lyric}</p>
                        )}
                      </div>
                      <div className="archiveFlags">
                        <button
                          disabled={busy}
                          aria-label="收藏录音"
                          aria-pressed={!!t.favorite}
                          title="收藏录音"
                          onClick={() =>
                            change([t.id], { favorite: !t.favorite })
                          }
                        >
                          <Heart />
                        </button>
                        <button
                          disabled={busy}
                          aria-label="个人最佳"
                          aria-pressed={!!t.best}
                          title="同版本同范围只保留一个个人最佳"
                          onClick={() => change([t.id], { best: !t.best })}
                        >
                          <Trophy />
                          个人最佳
                        </button>
                      </div>
                    </div>
                    <small>
                      {stampTake(t).split(" · ")[0]}　{when(t)}　
                      {bytes(t.audio.size)}
                    </small>
                    {t.note && <p className="archiveNote">{t.note}</p>}
                    <div className="archiveTools">
                      {chosen.lines.length === 1 ? (
                        <button onClick={() => filterLine(chosen.lines[0].id)}>
                          同句记录
                        </button>
                      ) : (
                        chosen.lines.length > 1 && (
                          <select
                            aria-label="同句记录"
                            value=""
                            onChange={(e) => filterLine(e.target.value)}
                          >
                            <option value="">同句记录</option>
                            {chosen.lines.map((l) => (
                              <option key={l.id} value={l.id}>
                                {clock(l.a)} · {l.jp}
                              </option>
                            ))}
                          </select>
                        )
                      )}
                      <button disabled={busy} onClick={() => edit(true)}>
                        <Pencil />
                        名称与备注
                      </button>
                      <button
                        onClick={() => {
                          reset();
                          setSegment(t);
                          select(t.id);
                        }}
                      >
                        <Files />
                        同段记录
                      </button>
                      <button onClick={() => exportWav(t, chosen.name)}>
                        <Download />
                        导出 WAV
                      </button>
                      {scope && (
                        <button onClick={() => scope.load(t)} disabled={busy}>
                          载入录音对照
                        </button>
                      )}
                    </div>
                    {scope?.dirty && t.id === scope.active && (
                      <small>
                        此处回听已保存的版本。请先处理录音窗口的未保存调整再批量管理此条。
                      </small>
                    )}
                    <ArchivePlayer
                      key={"tracks" + all.length}
                      current={t}
                      others={all}
                    />
                    <Growth key={"growth" + all.length} current={t} all={all} />
                  </div>
                </div>
              )}
              <p className="archiveFoot">
                仅本机保存 · 占用统计只计算 WAV 文件。曲库备份不含录音档案。
              </p>
              {editing && t && (
                <Modal
                  title="名称与备注"
                  icon={Pencil}
                  className="archiveEdit"
                  close={() => {
                    if (!busy) edit(false);
                  }}
                >
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fields = new FormData(e.currentTarget);
                      void change([t.id], {
                        title: String(fields.get("title")).trim(),
                        note: String(fields.get("note")).trim(),
                      });
                    }}
                  >
                    <label>
                      录音名称
                      <input
                        name="title"
                        maxLength={70}
                        placeholder={t.label}
                        defaultValue={t.title ?? ""}
                      />
                    </label>
                    <label>
                      练唱备注
                      <textarea
                        name="note"
                        maxLength={600}
                        rows={4}
                        placeholder="记录难点和下次想调整的地方"
                        defaultValue={t.note ?? ""}
                      />
                    </label>
                    {error && <p role="alert">{error}</p>}
                    <div className="modalActions">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => edit(false)}
                      >
                        取消
                      </button>
                      <button disabled={busy} type="submit" className="primary">
                        保存资料
                      </button>
                    </div>
                  </form>
                </Modal>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  );
}
