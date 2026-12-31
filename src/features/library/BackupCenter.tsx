import {
  disk,
  initialized,
  supportsDisk,
  previewSnapshot,
  readItem,
  selectBrowserMode,
  migrate,
  rpc,
} from "../../browser/disk";
import { library, recall } from "../companion/memory";
import { refreshModelLibrary } from "../companion/useCompanion";
import { useEffect, useState, useMemo } from "react";
import { Archive } from "lucide-react";
import { Modal } from "../../components/Modal";
import { moveSelection } from "../../components/selection";
import { mediaInventory, restoreMedia } from "../../browser/store";
import { recordings, restoreTakes } from "../../browser/takes";
import { libraryIndex, mergeBackup, planImport } from "../../domain/library";
import { maxBytes, preferences, type Transfer } from "../../browser/transfer";
import type { Song } from "../../domain/types";
import { bytes } from "../../domain/archive";
import "./transfer.css";
import { StorageCheck } from "./StorageCheck";
import { FullBackup } from "./FullBackup";
import type { Take } from "../../domain/recording";

type Catalog = {
  media: { key: string; file: { size: number } }[];
  takes: (Pick<Take, "id" | "title" | "label" | "created"> & {
    audio: { size: number };
  })[];
};
type Section = "full" | "storage" | "zip";

async function processZip<T>(input: File | Transfer): Promise<T> {
  const worker = new Worker(
    new URL("../../browser/transfer.worker.ts", import.meta.url),
  );
  try {
    return await new Promise<T>((resolve, reject) => {
      worker.onmessage = ({ data }) =>
        data.message ? reject(Error(data.message)) : resolve(data.result);
      worker.onerror = () =>
        reject(Error("备份处理失败，请尝试减少文件数量。"));
      worker.postMessage(input);
    });
  } finally {
    worker.terminate();
  }
}
const lastKey = "uta:last-zip-download";
function settings() {
  const values: Record<string, string> = {};
  for (const name of preferences) {
    const value = localStorage.getItem(name);
    if (value !== null) values[name] = value;
  }
  return values;
}

type HistoricalModel = {
  id: string;
  name: string;
  size: number;
  exists: boolean;
  available: boolean;
};
type Props = {
  songs: Song[];
  update: (next: Song[], reset?: string[]) => Promise<boolean>;
  close: () => void;
};
export default function BackupCenter({ songs, update, close }: Props) {
  const [local, setLocal] = useState<Transfer>();
  const [section, setSection] = useState<Section>(disk ? "full" : "zip");
  const [inventory, setInventory] = useState<Catalog>();
  const sections: [Section, string][] = disk
    ? [
        ["full", "完整备份"],
        ["storage", "快照与检查"],
        ["zip", "ZIP 迁移"],
      ]
    : [
        ["zip", "本机数据"],
        ["full", "完整备份"],
      ];
  const [retry, reloadList] = useState(0);
  const [incoming, preview] = useState<Transfer>();
  const [busy, status] = useState(disk ? "" : "正在读取本机数据…");
  const [error, report] = useState("");
  const [message, say] = useState("");
  const [replace, overwrite] = useState(false);
  const [prefs, include] = useState(true);
  const [skip, exclude] = useState(new Set<string>());
  const [space, estimate] = useState("");
  const [last, downloaded] = useState("");
  const [done, finish] = useState(false);
  const [moving, move] = useState(false);
  const [days, setDays] = useState<string[]>();
  const [source, setSource] = useState("");
  const [history, setHistory] = useState<{
    day: string;
    models: HistoricalModel[];
  }>();
  const [chosen, choose] = useState<string[]>([]);
  async function showModels(day: string) {
    const models = await rpc<HistoricalModel[]>({ op: "modelHistory", day });
    setHistory({ day, models });
    choose([]);
  }
  async function recoverModels() {
    if (!history || !chosen.length) return;
    const count = await rpc<number>({
      op: "restoreModels",
      day: history.day,
      ids: chosen,
    });
    setHistory(undefined);
    choose([]);
    say(
      "已恢复 " +
        count +
        " 个模型，跳过 " +
        (chosen.length - count) +
        " 个已有模型。当前显示的模型保持不变。",
    );
    try {
      await refreshModelLibrary();
    } catch {
      report("模型已保存，请刷新页面更新模型列表。");
    }
  }
  useEffect(() => {
    if (section !== "zip") return;
    let alive = true;
    status("正在读取本机数据…");
    const load = disk
      ? rpc<Catalog>({ op: "inventory" }).then((index) => {
          if (alive) {
            setInventory(index);
            setLocal({ songs, media: [], takes: [], settings: settings() });
          }
        })
      : Promise.all([mediaInventory(songs), recordings()]).then(
          ([items, takes]) => {
            if (!alive) return;
            const media = items.flatMap(({ key, file }) =>
              file ? [{ key, file }] : [],
            );
            setLocal({ songs, media, takes, settings: settings() });
          },
        );
    load
      .then(() => {
        if (!alive) return;
        downloaded(localStorage.getItem(lastKey) ?? "");
        status("");
      })
      .catch(() => {
        if (alive) {
          status("");
          report(
            disk
              ? "无法加载备份列表，请检查本机存储中的媒体和录音附件。"
              : "读取本机存储失败，请检查浏览器权限。",
          );
        }
      });
    navigator.storage
      ?.estimate?.()
      .then(({ usage, quota }) => {
        if (alive && usage !== undefined && quota)
          estimate("浏览器站点用量 " + bytes(usage) + " / " + bytes(quota));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [songs, retry, section]);
  const data = incoming ?? local;
  const catalog = incoming ?? inventory ?? local;
  const names = useMemo(
    () =>
      new Map(
        data?.songs.flatMap((s) =>
          s.versions.map((v) => [v.key, s.name + " · " + v.label] as const),
        ),
      ),
    [data?.songs],
  );
  const attached = new Set(catalog?.media.map((m) => m.key));
  const missing = [...names.keys()].filter(
    (k) => k.startsWith("local:") && !attached.has(k),
  );
  const plan = useMemo(
    () =>
      incoming &&
      planImport(songs, libraryIndex(songs, false).versions, incoming.songs),
    [songs, incoming],
  );
  const songNames = useMemo(
    () => new Map(songs.map((s) => [s.id, s.name])),
    [songs],
  );
  const files = useMemo(() => {
    const existing = new Set((inventory ?? local)?.takes.map((t) => t.id));
    const present = new Set((inventory ?? local)?.media.map((m) => m.key));
    return [
      ...(catalog?.media ?? []).map((m) => ({
        id: m.key,
        label: names.get(m.key)!,
        size: m.file.size,
        exists: !!incoming && present.has(m.key),
      })),
      ...(catalog?.takes ?? []).map((t) => ({
        id: "take:" + t.id,
        label:
          (t.title || t.label) + " · " + new Date(t.created).toLocaleString(),
        size: t.audio.size,
        exists: !!incoming && existing.has(t.id),
      })),
    ];
  }, [catalog, names, incoming, inventory, local]);
  const selected = files.filter((f) => !f.exists && !skip.has(f.id));
  const total = selected.reduce((sum, f) => sum + f.size, 0);
  const keys = new Set(selected.map((f) => f.id));
  function selection(data: Transfer): Transfer {
    return {
      ...data,
      media: data.media.filter((m) => keys.has(m.key)),
      takes: data.takes.filter((t) => keys.has("take:" + t.id)),
      settings: prefs ? data.settings : {},
    };
  }
  async function run(label: string, action: () => Promise<void>) {
    if (busy) return;
    status(label);
    report("");
    say("");
    try {
      await action();
    } catch (e) {
      report(e instanceof Error ? e.message : "无法完成操作，请检查存储空间。");
    } finally {
      status("");
    }
  }
  async function save() {
    const pack = selection(local!);
    if (disk && inventory) {
      for (const { key, file } of inventory.media)
        if (keys.has(key)) {
          const value = await readItem<File>("media", key);
          if (!value || value.size !== file.size)
            throw Error("媒体已变化，请重新打开备份面板。");
          pack.media.push({ key, file: value });
        }
      for (const { id, audio } of inventory.takes)
        if (keys.has("take:" + id)) {
          const take = await readItem<Take>("recordings", id);
          if (!take || take.audio.size !== audio.size)
            throw Error("录音已变化，请重新打开备份面板。");
          pack.takes.push(take);
        }
    }
    const zip = await processZip<Blob>(pack);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(zip);
    a.download = "uta-note-" + new Date().toISOString().slice(0, 10) + ".zip";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    const now = new Date().toISOString();
    downloaded(now);
    say("已请求下载 " + bytes(zip.size) + "，请确认文件已保存。");
    try {
      localStorage.setItem(lastKey, now);
    } catch {}
  }
  async function enable() {
    const items = await library();
    const models = [];
    for (const item of items) {
      const saved = await recall(items, item.id);
      if (!saved) throw Error("读取已记住的模型失败。");
      models.push({ ...saved, name: item.name });
    }
    await migrate(songs, local!.media, local!.takes, models, status);
    selectBrowserMode(false);
  }
  async function restore() {
    const pack = selection(incoming!);
    const next = mergeBackup(songs, plan!, replace);
    let stage = "曲库";
    const completed: string[] = [];
    try {
      if (plan!.additions.length || (replace && plan!.conflicts.length)) {
        if (
          !(await update(next, replace ? plan!.conflicts.map((s) => s.id) : []))
        )
          throw Error();
      }
      completed.push(
        "新增 " +
          plan!.additions.length +
          " 首，覆盖 " +
          (replace ? plan!.conflicts.length : 0) +
          " 首",
      );
      stage = "媒体";
      const count = await restoreMedia(pack.media);
      completed.push(
        "补齐 " +
          count +
          " 个媒体" +
          (count < pack.media.length
            ? "，跳过 " +
              (pack.media.length - count) +
              " 个未关联或已存在的文件"
            : ""),
      );
      stage = "录音";
      completed.push("新增 " + (await restoreTakes(pack.takes)) + " 份录音");
      stage = "偏好设置";
      for (const [key, value] of Object.entries(pack.settings))
        localStorage.setItem(key, value);
      say(
        "恢复完成。" +
          completed.join(" · ") +
          (prefs ? "。刷新页面以应用设置。" : "。"),
      );
      finish(true);
    } catch {
      finish(true);
      throw Error(
        stage +
          "恢复失败，请检查剩余空间和曲库保存状态。" +
          (completed.length ? "已完成：" + completed.join(" · ") : "") +
          " 请刷新后重新预览。",
      );
    }
  }
  return (
    <Modal
      title="备份与迁移"
      className="transferDialog"
      section={incoming ? 3 : sections.findIndex(([key]) => key === section)}
      navigation={
        supportsDisk() && (disk || !initialized) && !incoming && !done ? (
          <nav
            className="transferNav"
            onKeyDown={moveSelection}
            aria-label="备份工具"
          >
            {sections.map(([key, name]) => (
              <button
                key={key}
                disabled={!!busy}
                aria-pressed={section === key}
                onClick={() => {
                  if (section === key) return;
                  report("");
                  say("");
                  setLocal(undefined);
                  setInventory(undefined);
                  setSection(key);
                }}
              >
                {name}
              </button>
            ))}
          </nav>
        ) : undefined
      }
      icon={Archive}
      close={() => {
        if (!busy) close();
      }}
    >
      <section className="transfer">
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        {message && <p role="status">{message}</p>}
        {section === "full" && !incoming && !done && (
          <FullBackup disabled={!!busy} run={run} />
        )}
        {section === "storage" && !incoming && !done && <StorageCheck />}
        {section === "zip" && disk && !local && !busy && error && (
          <button
            onClick={() => {
              report("");
              status("正在重新读取本机数据…");
              reloadList((n) => n + 1);
            }}
          >
            重新加载备份列表
          </button>
        )}
        {!done && (data || section === "storage") && (
          <fieldset disabled={!!busy}>
            {!incoming && (!disk || section === "storage") && (
              <section className="databaseMode">
                <strong>
                  数据位置 · {disk ? "本机 SQLite" : "当前浏览器 IndexedDB"}
                </strong>
                {!supportsDisk() ? (
                  <small>
                    仅在本机通过 localhost 或 127.0.0.1 访问时可启用 SQLite。
                  </small>
                ) : initialized ? (
                  <>
                    <small>
                      {disk
                        ? "同一台电脑上的浏览器共享曲库、录音、媒体和模型。每天首次打开时尝试保存数据库快照，保留最近 7 份。"
                        : "仅本标签页使用原浏览器数据库。可先导出 ZIP，切回共享曲库后再合并。"}
                    </small>
                    {disk && (
                      <button
                        onClick={() =>
                          run("正在检查快照…", async () => {
                            const { day } = await rpc<{ day: string }>({
                              op: "backup",
                            });
                            say(
                              "数据库快照已就绪 · " +
                                day +
                                "。迁移时请一并复制附件目录。",
                            );
                          })
                        }
                      >
                        检查今日快照
                      </button>
                    )}
                    {disk && (
                      <button
                        onClick={() =>
                          run("正在读取快照列表…", async () => {
                            setDays(await rpc<string[]>({ op: "history" }));
                          })
                        }
                      >
                        查看历史快照
                      </button>
                    )}
                    {disk && days && (
                      <>
                        <small>
                          {days.length
                            ? "按 UTC 日期选择快照。预览不会修改曲库。"
                            : "暂无快照，请先检查今日快照。"}
                        </small>
                        {days.map((day) => (
                          <div className="snapshotRow" key={day}>
                            <button
                              onClick={() =>
                                run("正在核对快照与附件…", async () => {
                                  try {
                                    const value = await previewSnapshot(day);
                                    setInventory(
                                      await rpc<Catalog>({ op: "inventory" }),
                                    );
                                    setSource(day);
                                    preview(value);
                                    exclude(new Set());
                                    include(false);
                                    overwrite(false);
                                  } catch {
                                    throw Error(
                                      "无法读取快照，请检查数据库和附件是否完整。当前曲库未修改。",
                                    );
                                  }
                                })
                              }
                            >
                              预览 {day}
                            </button>
                            <button
                              aria-label={"查看模型 " + day}
                              onClick={() =>
                                run("正在检查模型附件…", () => showModels(day))
                              }
                            >
                              查看模型
                            </button>
                            {history?.day === day && (
                              <section className="snapshotModels">
                                <strong>
                                  Live2D 模型 · {history.models.length} 个
                                </strong>
                                {history.models.map((item) => (
                                  <label key={item.id}>
                                    <input
                                      type="checkbox"
                                      disabled={item.exists || !item.available}
                                      checked={chosen.includes(item.id)}
                                      onChange={(e) =>
                                        choose(
                                          e.target.checked
                                            ? [...chosen, item.id]
                                            : chosen.filter(
                                                (id) => id !== item.id,
                                              ),
                                        )
                                      }
                                    />
                                    {item.name} · {bytes(item.size)}{" "}
                                    {item.exists
                                      ? "· 已存在"
                                      : !item.available
                                        ? "· 附件缺失或大小异常"
                                        : ""}
                                  </label>
                                ))}
                                <small>
                                  仅补回选中的模型，不修改曲库、当前显示偏好或
                                  Cubism Core。
                                </small>
                                <button
                                  disabled={!chosen.length}
                                  onClick={() =>
                                    run("正在恢复模型…", recoverModels)
                                  }
                                >
                                  确认恢复模型（{chosen.length}）
                                </button>
                                <button onClick={() => setHistory(undefined)}>
                                  关闭模型列表
                                </button>
                              </section>
                            )}
                          </div>
                        ))}
                      </>
                    )}
                    <button onClick={() => selectBrowserMode(disk)}>
                      {disk ? "切回此浏览器旧数据" : "返回共享曲库"}
                    </button>
                  </>
                ) : (
                  <>
                    <small>
                      将当前曲库、所有可用媒体、录音和已保存的模型复制到项目
                      data 目录。原浏览器数据保留。密钥和界面偏好仍在浏览器中。
                    </small>
                    {!moving ? (
                      <button onClick={() => move(true)}>迁移到 SQLite</button>
                    ) : (
                      <>
                        <p>
                          启用后，本机所有可访问此服务的浏览器将共享这些数据。请先保存重要文件并关闭其他练歌标签页。迁移包含所有可用附件，不受下方
                          ZIP 勾选限制。
                        </p>
                        {missing.length > 0 && (
                          <p>
                            缺少 {missing.length}{" "}
                            个媒体文件，迁移后需要重新关联。
                          </p>
                        )}
                        <button
                          className="primary"
                          onClick={() => run("正在检查已保存模型…", enable)}
                        >
                          确认迁移并启用共享曲库
                        </button>
                        <button onClick={() => move(false)}>暂不迁移</button>
                      </>
                    )}
                  </>
                )}
              </section>
            )}
            {data && (
              <>
                <strong>
                  {incoming ? "恢复预览" : "本机数据"} {source} ·{" "}
                  {data.songs.length} 首歌曲
                </strong>
                <small>
                  {space}{" "}
                  {last &&
                    " · 上次请求下载 " + new Date(last).toLocaleDateString()}
                </small>
                {!incoming &&
                  (!last || Date.now() - Date.parse(last) > 7 * 86400000) && (
                    <small>建议每周导出一次，清除站点数据前请先保存。</small>
                  )}
                {plan && (
                  <>
                    <p>
                      新增 {plan.additions.length} 首 · 同 ID{" "}
                      {plan.conflicts.length} 首 · 版本冲突跳过{" "}
                      {plan.duplicateVideos.length} 首
                    </p>
                    {(plan.conflicts.length > 0 ||
                      plan.duplicateVideos.length > 0) && (
                      <details>
                        <summary>查看冲突歌曲</summary>
                        {plan.conflicts.map((s) => (
                          <p key={s.id}>
                            {songNames.get(s.id)} → {s.name} ·{" "}
                            {replace ? "将覆盖" : "保留本机"}
                          </p>
                        ))}
                        {plan.duplicateVideos.map((s) => (
                          <p key={s.id}>{s.name} · 版本已属于其他歌曲，跳过</p>
                        ))}
                      </details>
                    )}
                    {plan.conflicts.length > 0 && (
                      <label>
                        <input
                          type="checkbox"
                          checked={replace}
                          onChange={(e) => overwrite(e.target.checked)}
                        />
                        覆盖同 ID
                        歌曲及练习记录（会移除备份中没有的版本及其本地媒体）
                      </label>
                    )}
                    <small>
                      默认保留当前曲库。已有媒体和同 ID 录音不会被覆盖。
                    </small>
                  </>
                )}
                {(["媒体", "录音"] as const).map((name, i) => {
                  const list = files.filter(
                    (f) => f.id.startsWith("take:") === !!i,
                  );
                  const all = list.every((f) => skip.has(f.id) || f.exists);
                  return (
                    <details key={name}>
                      <summary>
                        {name} · 已选{" "}
                        {list.filter((f) => keys.has(f.id)).length} /{" "}
                        {list.length}
                      </summary>
                      {!!list.length && (
                        <button
                          onClick={() => {
                            const next = new Set(skip);
                            for (const f of list)
                              if (all) next.delete(f.id);
                              else next.add(f.id);
                            exclude(next);
                          }}
                        >
                          {all ? "全选" : "全不选"}
                        </button>
                      )}
                      {list.map((f) => (
                        <label key={f.id}>
                          <input
                            type="checkbox"
                            disabled={f.exists}
                            checked={keys.has(f.id)}
                            onChange={() => {
                              const next = new Set(skip);
                              if (!next.delete(f.id)) next.add(f.id);
                              exclude(next);
                            }}
                          />
                          {f.label} · {bytes(f.size)}{" "}
                          {f.exists ? "（已有）" : ""}
                        </label>
                      ))}
                    </details>
                  );
                })}
                {missing.length > 0 && (
                  <details>
                    <summary>{missing.length} 个本地版本未附媒体</summary>
                    <small>可另行关联或从其他分卷补齐。</small>
                    {missing.map((key) => (
                      <p key={key}>{names.get(key)}</p>
                    ))}
                  </details>
                )}
                {source ? (
                  <small>
                    仅恢复歌曲、练习记录及勾选的附件。模型和浏览器设置保持不变。恢复分步写入，中途失败时已完成的步骤会保留。
                  </small>
                ) : (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={prefs}
                        onChange={(e) => include(e.target.checked)}
                      />
                      {incoming ? "覆盖" : "包含"}显示偏好与歌词来源（
                      {Object.keys(data.settings).length} 项）
                    </label>
                    <small>
                      不含 API 密钥、Live2D 模型或 Core。ZIP
                      未加密，可能包含私人录音与笔记，请妥善保管。
                    </small>
                    <strong>已选文件 {bytes(total)} · 上限 384 MiB</strong>
                    {total > maxBytes && (
                      <p role="alert">请展开媒体或录音，分批勾选并导出。</p>
                    )}
                  </>
                )}
                {incoming ? (
                  <>
                    <button
                      className="primary"
                      onClick={() => run("正在恢复…", restore)}
                    >
                      确认恢复
                    </button>
                    <button
                      onClick={() => {
                        preview(undefined);
                        setSource("");
                        exclude(new Set());
                        include(true);
                        report("");
                      }}
                    >
                      取消预览
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="primary"
                      disabled={total > maxBytes}
                      onClick={() => run("正在打包并校验…", save)}
                    >
                      导出 ZIP 备份
                    </button>
                    <label className="btn importButton">
                      选择 ZIP 恢复
                      <input
                        type="file"
                        accept=".zip"
                        aria-label="选择 ZIP 恢复"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (file)
                            void run("正在校验文件…", async () => {
                              const value = await processZip<Transfer>(file);
                              preview(value);
                              exclude(new Set());
                              include(false);
                              overwrite(false);
                            });
                        }}
                      />
                    </label>
                  </>
                )}
              </>
            )}
          </fieldset>
        )}
        {done && <button onClick={close}>完成</button>}
      </section>
    </Modal>
  );
}
