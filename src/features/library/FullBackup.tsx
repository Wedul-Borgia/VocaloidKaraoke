import { useState, useEffect, useRef } from "react";
import { rpc, disk, selectBrowserMode } from "../../browser/disk";
import { bytes } from "../../domain/archive";
import { LibraryConflict } from "../../domain/repository";
import { BackupSchedule } from "./BackupSchedule";

type Copy = {
  id: string;
  created: string;
  songs: number;
  media: number;
  recordings: number;
  models: number;
  size: number;
  sha256: string;
  safety: boolean;
  automatic?: boolean;
  damaged: number;
  invalid?: boolean;
};
type List = { items: Copy[]; stamp: string };
const categories = {
  media: "本地媒体",
  recordings: "录音",
  models: "Live2D 模型",
};
type Verification = {
  verified: number;
  issues: {
    bucket?: keyof typeof categories;
    label?: string;
    file?: string;
    reason: string;
  }[];
};
type Props = {
  disabled: boolean;
  run: (label: string, action: () => Promise<void>) => Promise<void>;
};
export function FullBackup({ disabled, run }: Props) {
  const [list, setList] = useState<List>();
  const [selected, select] = useState<Copy>();
  const [created, setCreated] = useState("");
  const [checking, setChecking] = useState("");
  const [reports, setReports] = useState<Record<string, Verification>>({});
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function verify(copy: Copy) {
    const task = new AbortController();
    controller.current = task;
    select(undefined);
    setChecking(copy.id);
    try {
      const result = await rpc<Verification>(
        { op: "fullVerify", id: copy.id, sha256: copy.sha256 },
        task.signal,
      );
      setReports((prev) => ({ ...prev, [copy.id]: result }));
    } catch {
      if (!task.signal.aborted)
        setReports((prev) => ({
          ...prev,
          [copy.id]: {
            verified: 0,
            issues: [
              { reason: "校验未完成，请检查本机服务、备份清单及数据库文件。" },
            ],
          },
        }));
    } finally {
      setChecking("");
    }
  }
  async function refresh() {
    select(undefined);
    setReports({});
    setList(await rpc<List>({ op: "fullList" }));
  }
  async function create() {
    setCreated("");
    let copy: Copy;
    try {
      copy = await rpc<Copy>({ op: "fullCreate" });
    } catch {
      throw Error("完整备份未完成，请检查附件和磁盘剩余空间。");
    }
    setCreated(copy.id);
    await refresh();
  }
  async function restore() {
    if (!selected || !list) return;
    try {
      await rpc({
        op: "fullRestore",
        stamp: list.stamp,
        id: selected.id,
        sha256: selected.sha256,
      });
    } catch (e) {
      select(undefined);
      if (e instanceof LibraryConflict)
        throw Error("共享库已变化，请刷新页面并重新选择备份。");
      throw Error("未能确认恢复结果，请刷新检查当前库、备份文件及磁盘空间。");
    }
    selectBrowserMode(false);
  }
  return (
    <fieldset disabled={disabled} className="databaseMode fullBackup">
      <strong>{disk ? "备份整个共享库" : "从完整备份恢复共享库"}</strong>
      <small>
        包含歌曲、练习记录、录音、媒体和模型。默认保存到
        data/full-backups，建议另存到其他磁盘。
      </small>
      {disk && <BackupSchedule />}
      <div className={disk ? "backupActions" : undefined}>
        {disk && (
          <button
            className="primary"
            disabled={!!checking}
            onClick={() => run("正在复制数据库并校验附件…", create)}
          >
            创建完整备份
          </button>
        )}
        <button
          disabled={!!checking}
          onClick={() => run("正在读取完整备份…", refresh)}
        >
          查看完整备份
        </button>
      </div>
      {created && <small role="status">完整备份已保存 · {created}</small>}
      {list && !list.items.length && <small>暂无完整备份。</small>}
      {list?.items.map((item) =>
        item.invalid ? (
          <small key={item.id}>清单无法读取 · {item.id}</small>
        ) : (
          <details key={item.id}>
            <summary>
              {new Date(item.created).toLocaleString()} · {bytes(item.size)}{" "}
              {item.safety ? "· 恢复前副本" : ""}{" "}
              {item.automatic ? "· 定时备份" : ""}{" "}
              {item.damaged ? "· 不完整" : ""}
              {reports[item.id] &&
                (reports[item.id].issues.length
                  ? " · 校验未通过"
                  : " · 已校验")}
            </summary>
            <p>
              {item.songs} 首歌曲 · {item.media} 个媒体 · {item.recordings}{" "}
              份录音 · {item.models} 个模型
            </p>
            <small>{item.id}</small>
            {checking === item.id ? (
              <>
                <p role="status">正在核对备份数据库及附件内容…</p>
                <button onClick={() => controller.current?.abort()}>
                  取消备份校验
                </button>
              </>
            ) : (
              <>
                <button disabled={!!checking} onClick={() => verify(item)}>
                  {reports[item.id] ? "重新校验备份" : "校验此备份"}
                </button>
                {reports[item.id] &&
                  (reports[item.id].issues.length ? (
                    <>
                      <p role="alert">
                        校验未通过 · {reports[item.id].issues.length} 项问题
                      </p>
                      <ul>
                        {reports[item.id].issues.map((issue, index) => (
                          <li key={index}>
                            {[
                              issue.bucket && categories[issue.bucket],
                              issue.label,
                              issue.file,
                              issue.reason,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </li>
                        ))}
                      </ul>
                      <small>
                        请重新复制完整的备份目录后复查，或选择其他备份。
                      </small>
                    </>
                  ) : (
                    <p role="status">
                      备份校验通过 · 数据库及 {reports[item.id].verified} 项附件
                    </p>
                  ))}
              </>
            )}
            {item.damaged ? (
              <p>
                原库有 {item.damaged} 项附件异常。已保留可读文件，无法整库恢复。
              </p>
            ) : selected?.id === item.id ? (
              <>
                <p role="alert">
                  {disk
                    ? "这会替换共享库和全部练习进度。恢复前会保存当前库副本，损坏的副本仅供手动找回文件。请关闭其他练歌页面。"
                    : "将启用备份中的 SQLite 共享库。浏览器旧数据会保留，不会自动合并。"}
                </p>
                <button
                  className="primary"
                  onClick={() =>
                    run("正在校验备份并恢复共享库，请勿关闭页面…", restore)
                  }
                >
                  确认整库恢复
                </button>
                <button onClick={() => select(undefined)}>取消恢复</button>
              </>
            ) : (
              <button
                disabled={!!checking || !!reports[item.id]?.issues.length}
                onClick={() => select(item)}
              >
                恢复此备份
              </button>
            )}
          </details>
        ),
      )}
    </fieldset>
  );
}
