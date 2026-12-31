import { useState, useRef, useEffect } from "react";
import { rpc } from "../../browser/disk";
import { bytes } from "../../domain/archive";

const labels = { media: "本地媒体", recordings: "录音", models: "Live2D 模型" };
type Bucket = keyof typeof labels;
type Report = {
  verified?: number;
  skipped?: { bucket: Bucket; label: string; file?: string }[];
  databaseBytes: number;
  backupBytes: number;
  backups: number;
  groups: {
    bucket: Bucket;
    size: number;
    current: number;
    files: number;
    records: number;
  }[];
  problems: { bucket: Bucket; label: string; file?: string; reason: string }[];
};

export function StorageCheck() {
  const [report, setReport] = useState<Report>();
  const [pending, setPending] = useState<"quick" | "deep">();
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const [failed, setFailed] = useState(false);
  async function inspect(deep: boolean) {
    const task = new AbortController();
    controller.current = task;
    setPending(deep ? "deep" : "quick");
    setFailed(false);
    setReport(undefined);
    try {
      setReport(await rpc<Report>({ op: "inspect", deep }, task.signal));
    } catch {
      if (!task.signal.aborted) setFailed(true);
    } finally {
      setPending(undefined);
    }
  }
  const total =
    report &&
    report.groups.reduce(
      (sum, g) => sum + g.size,
      report.databaseBytes + report.backupBytes,
    );
  const retained = report?.groups.reduce(
    (sum, g) => sum + g.size - g.current,
    0,
  );
  return (
    <section className="databaseMode storageCheck">
      <div>
        <button disabled={!!pending} onClick={() => inspect(false)}>
          {pending === "quick"
            ? "正在检查…"
            : report
              ? "重新检查"
              : "检查本机存储"}
        </button>
        {pending === "deep" ? (
          <button onClick={() => controller.current?.abort()}>取消校验</button>
        ) : (
          <button disabled={!!pending} onClick={() => inspect(true)}>
            校验附件内容
          </button>
        )}
      </div>
      {pending === "deep" ? (
        <p role="status">
          正在逐个读取本机附件并核对 SHA-256，大文件可能需要几分钟。
        </p>
      ) : (
        <small>
          快速检查核对文件类型和大小。内容校验还会与上传时保存的 SHA-256 比对。
        </small>
      )}
      {failed && (
        <p role="alert">检查失败，请确认本机服务正在运行且数据目录可读。</p>
      )}
      {report && (
        <>
          <strong>数据库与附件共 {bytes(total!)}</strong>
          <small>
            数据库 {bytes(report.databaseBytes)} · {report.backups} 份快照{" "}
            {bytes(report.backupBytes)}
          </small>
          {report.groups.map((g) => (
            <div key={g.bucket}>
              <span>
                {labels[g.bucket]} · {g.records} 条记录
              </span>
              <span>
                {g.files} 个文件 · {bytes(g.size)}
              </span>
            </div>
          ))}
          {!!retained && (
            <small>
              其中 {bytes(retained)}{" "}
              未被当前曲库或模型库引用，可能由快照保留或正在上传。请勿手动清理。
            </small>
          )}
          {report.problems.length ? (
            <>
              <p role="alert">发现 {report.problems.length} 项附件异常</p>
              <ul>
                {report.problems.map((p, i) => (
                  <li key={i}>
                    {labels[p.bucket]} · {p.label} {p.file} · {p.reason}
                  </li>
                ))}
              </ul>
              <small>
                请从完整备份找回缺失文件，或重新导入原文件。快照与当前库共用附件。
              </small>
            </>
          ) : (
            <p role="status">
              {report.skipped?.length
                ? "文件大小检查通过，部分内容未校验"
                : "当前库附件检查通过"}
            </p>
          )}
          {report.verified !== undefined && (
            <small>内容校验通过 {report.verified} 项</small>
          )}
          {!!report.skipped?.length && (
            <details>
              <summary>{report.skipped.length} 项缺少原始校验值</summary>
              <small>旧版附件未记录校验值，无法确认其内容是否变化。</small>
              <ul>
                {report.skipped.map((p, i) => (
                  <li key={i}>
                    {labels[p.bucket]} · {p.label} {p.file}
                  </li>
                ))}
              </ul>
            </details>
          )}
          <button onClick={() => setReport(undefined)}>收起检查结果</button>
        </>
      )}
    </section>
  );
}
