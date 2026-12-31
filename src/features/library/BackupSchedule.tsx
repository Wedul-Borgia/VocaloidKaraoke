import { useState, useEffect, useRef } from "react";
import { rpc } from "../../browser/disk";
import { bytes } from "../../domain/archive";
import { LibraryConflict } from "../../domain/repository";

type Settings = {
  frequency: string;
  hour: number;
  keep: number;
  reserve: number;
  revision?: string;
};
type Status = Settings & {
  free: number;
  estimate: number;
  low: boolean;
  next: number | null;
  last: number | null;
  running: boolean;
  error: "space" | "failed" | "retention" | null;
};
const display = (time: number) => new Date(time).toLocaleString();
const errors = {
  space: "磁盘空间不足，已暂停本次备份。",
  failed: "备份失败，请检查附件完整性和磁盘权限。",
  retention: "备份已完成，部分旧副本无法安全清理，已保留。",
};
export function BackupSchedule() {
  const [current, setCurrent] = useState<Status>();
  const [draft, setDraft] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function load(settings?: Settings) {
    setBusy(true);
    setMessage("");
    try {
      const value = await rpc<Status>(
        settings ? { ...settings, op: "scheduleSet" } : { op: "scheduleGet" },
      );
      setCurrent(value);
      setDraft({
        frequency: value.frequency,
        hour: value.hour,
        keep: value.keep,
        reserve: value.reserve,
        revision: value.revision,
      });
      if (settings) setMessage("备份计划已保存");
    } catch (e) {
      setMessage(
        e instanceof LibraryConflict
          ? "计划已变化或正在执行，请刷新状态。"
          : "无法读取或保存计划，请检查本机服务。",
      );
    } finally {
      setBusy(false);
    }
  }
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void load();
  }, []);
  return (
    <>
      {current && (
        <small className="capacity">
          <span>
            磁盘可用<b>{(current.free / 2 ** 30).toFixed(1)} GiB</b>
          </span>
          <span>
            预计每份<b>{bytes(current.estimate)}</b>
          </span>
          <span>
            预留空间<b>{current.reserve} GiB</b>
          </span>
        </small>
      )}
      {current?.low && (
        <p role="alert">
          剩余空间不足以在备份后预留 {current.reserve} GiB。
          {current.frequency !== "off" && "定时任务将跳过并在一小时后重试。"}
        </p>
      )}
      {current?.error && <p role="alert">{errors[current.error]}</p>}
      <details className="schedule">
        <summary>
          定时完整备份 ·{" "}
          {current
            ? current.running
              ? "执行中"
              : current.frequency === "off"
                ? "未开启"
                : current.frequency === "daily"
                  ? "每天"
                  : "每周日"
            : "设置"}
        </summary>
        <fieldset disabled={busy}>
          {draft && current && (
            <>
              <small>
                {current.last
                  ? "上次成功 " + display(current.last)
                  : "尚无成功记录"}
                {current.next && !current.running
                  ? " · 下次 " + display(current.next)
                  : ""}
              </small>
              <label>
                频率
                <select
                  aria-label="频率"
                  value={draft.frequency}
                  onChange={(e) =>
                    setDraft({ ...draft, frequency: e.target.value })
                  }
                >
                  <option value="off">关闭</option>
                  <option value="daily">每天</option>
                  <option value="weekly">每周日</option>
                </select>
              </label>
              {draft.frequency !== "off" && (
                <>
                  <label>
                    本机时间
                    <select
                      aria-label="本机时间"
                      value={draft.hour}
                      onChange={(e) =>
                        setDraft({ ...draft, hour: Number(e.target.value) })
                      }
                    >
                      {Array.from({ length: 24 }, (_, i) => (
                        <option key={i} value={i}>
                          {String(i).padStart(2, "0")}:00
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    保留最近
                    <select
                      aria-label="保留最近"
                      value={draft.keep}
                      onChange={(e) =>
                        setDraft({ ...draft, keep: Number(e.target.value) })
                      }
                    >
                      {[1, 3, 7, 14].map((n) => (
                        <option key={n} value={n}>
                          {n} 份
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                磁盘预留
                <select
                  aria-label="磁盘预留"
                  value={draft.reserve}
                  onChange={(e) =>
                    setDraft({ ...draft, reserve: Number(e.target.value) })
                  }
                >
                  {[1, 5, 10, 20].map((n) => (
                    <option key={n} value={n}>
                      {n} GiB
                    </option>
                  ))}
                </select>
              </label>
              <small>
                本机服务运行时执行，停服错过的任务会在重启后补做一次。新备份成功后才会删除超出数量的本机定时副本。关闭计划会保留已有副本。
              </small>
              <button disabled={current.running} onClick={() => load(draft)}>
                保存备份计划
              </button>
            </>
          )}
          <button onClick={() => load()}>刷新计划状态</button>
        </fieldset>
        {message && <small role="status">{message}</small>}
      </details>
    </>
  );
}
