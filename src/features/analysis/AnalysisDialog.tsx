import { useConfirm } from "@/components/ui/confirm";
import { requestStudy } from "../../browser/api";
import { useEffect, useRef, useState, useMemo } from "react";
import {
  planBatch,
  recoverRows,
  mergeRepairs,
  restoreDraft,
} from "../../domain/reading/analysis-batches.ts";
import "./analysis-batches.css";
import { SettingsButton } from "../settings/Settings";
import { useProfile } from "../settings/ai-profile";
import { X, Copy, FileUp, Download } from "lucide-react";
import type { Line, Version } from "../../domain/model.ts";
import {
  repeatSuggestions,
  applyAnalysis,
  parseAnalysis,
  prepareAnalysisJson,
  promptFor,
  type Analysis,
} from "../../domain/reading/analysis.ts";

export function AnalysisDialog({
  initialApi,
  versionKey,
  lines,
  all,
  versions,
  save,
  close,
}: {
  initialApi: boolean;
  versionKey: string;
  lines: Line[];
  all: Line[];
  versions: Version[];
  save: (a: Line[]) => Promise<boolean>;
  close: () => void;
}) {
  const ask = useConfirm();

  const ref = useRef<HTMLDialogElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const draftKey = "uta:analysisDraft:" + versionKey;
  const [draft] = useState(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const results = restoreDraft(raw, lines);
        if (results.size) {
          const data = JSON.parse(raw);
          return {
            results,
            depth: ["标准", "深度", "快速"].find((d) => d === data.depth),

            repeat: data.repeat !== false,

            scope: ["未解析", "整首"].find((v) => v === data.scope),
            omitted: lines
              .filter(
                (l) =>
                  Array.isArray(data.omitted) && data.omitted.includes(l.id),
              )
              .map((l) => l.id),
          };
        }
      }
    } catch {
      /* A draft is optional. Never load unvalidated results. */
    }
  });
  const [depth, setDepth] = useState(draft?.depth ?? "标准"),
    [scope, setScope] = useState(draft?.scope ?? "整首");
  const [raw, write] = useState(""),
    [msg, tell] = useState(""),
    [fallback, show] = useState("");
  const [keep, preserve] = useState(true),
    [ruby, annotate] = useState(true);
  const [staged, stage] = useState(
    draft?.results ?? new Map<string, Analysis>(),
  );
  const [omitted, omit] = useState(draft?.omitted ?? []);
  const [temporary, setTemporary] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recovery, setRecovery] = useState<unknown[]>([]);
  const [repairing, repairMode] = useState(false);
  const [answer, setAnswer] = useState("");
  const [repairError, warn] = useState("");

  const applied = lines.filter((l) => l.analysis);
  const [repeat, reuse] = useState(draft?.repeat ?? true);
  const [incoming, setPreview] = useState<ReturnType<typeof parseAnalysis>>();
  const [skip, exclude] = useState<string[]>(() => [
    ...omitted,
    ...lines.filter((l) => l.analysis?.reviewed).map((l) => l.id),
  ]);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [api, setApi] = useState(initialApi);
  const [profile] = useProfile("DeepSeek");
  const [busy, run] = useState(false);
  const [status, report] = useState("");
  const task = useRef<AbortController | null>(null);
  useEffect(() => () => task.current?.abort(), []);
  async function requestAnalysis(fix = false) {
    if (task.current) return;
    const controller = new AbortController();
    task.current = controller;
    run(true);
    report("");
    try {
      const res = await requestStudy(
        {
          mode: "deepRead",
          key: profile.key.trim(),
          model: profile.model,
          prompt: promptFor(lines, fix ? remaining : target, depth),
        },
        controller.signal,
      );
      const data = await res.json();
      controller.signal.throwIfAborted();
      if (!res.ok || typeof data.raw !== "string") {
        const labels: Record<string, string> = {
          key: "API Key 无效或未授权。",
          balance: "DeepSeek 账户余额不足。",
          limit: "请求过于频繁，请稍后重试。",
          input: "请检查模型、密钥或歌词长度。",
          format: "模型没有返回有效文本。",
          timeout: "请求超时，请检查用量后再决定是否重试。",
        };
        report(
          labels[data.error] || "DeepSeek 请求失败，请检查网络及本机服务。",
        );
        return;
      }
      if (fix && incoming) {
        try {
          check(mergeRepairs(lines, incoming.rows, remaining, data.raw), true);
        } catch {
          repairMode(true);
          setAnswer(data.raw);
          warn("补答未通过校验，请检查下方补答内容。原预览已保留。");
          return;
        }
      } else check(data.raw);
      report(
        (data.truncated
          ? "输出被截断，请提取完整条目后检查缺失句。"
          : "返回内容已校验，请核对后再应用。") +
          (Number.isInteger(data.tokens)
            ? " 用量 " + data.tokens + " tokens"
            : ""),
      );
    } catch {
      report(
        controller.signal.aborted
          ? "已停止，已发送的请求仍可能计费。"
          : "请求失败，请检查本机服务与网络。",
      );
    } finally {
      task.current = null;
      run(false);
    }
  }
  const requested = lines.flatMap((l, i) =>
    scope === "整首" || !l.analysis ? [i + 1] : [],
  );

  const { pending, target, duplicates } = planBatch(
    lines,
    requested,
    staged,
    repeat,
    0,
  );
  const visibleStage = staged;
  const explicit = new Map([...visibleStage, ...(incoming?.good ?? [])]);
  const repeated = repeat
    ? repeatSuggestions(lines, explicit)
    : new Map<string, Analysis>();
  for (const issue of incoming?.errors ?? [])
    if (issue.id) repeated.delete(issue.id);
  const preview =
    incoming || visibleStage.size || repeated.size
      ? {
          good: new Map([...explicit, ...repeated]),
          errors: incoming?.errors ?? [],
        }
      : undefined;
  const invalid = new Set(incoming?.errors.map((e) => e.id));
  const remaining = lines.flatMap((l, i) =>
    invalid.has(l.id) || (target.includes(i + 1) && !preview?.good.has(l.id))
      ? [i + 1]
      : [],
  );
  const missing = remaining.filter(
    (n) => !incoming?.errors.some((e) => e.id === lines[n - 1].id),
  );
  function exportApplied() {
    const data = lines.flatMap((l, i) =>
      l.analysis ? [{ n: i + 1, ...l.analysis }] : [],
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify({ lines: data }, null, 2)], {
        type: "application/json",
      }),
    );
    a.download = "精读-" + versionKey.replace(/[^a-z0-9_-]/gi, "-") + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const reusable = useMemo(() => {
    const dict = new Map<string, Analysis | null>();
    for (const v of versions)
      if (v.lines !== all)
        for (const l of v.lines)
          if (l.analysis) {
            if (
              dict.has(l.jp) &&
              JSON.stringify(dict.get(l.jp)) !== JSON.stringify(l.analysis)
            )
              dict.set(l.jp, null);
            else dict.set(l.jp, l.analysis);
          }
    return lines.flatMap((l, i) =>
      !l.analysis && dict.get(l.jp) ? [{ n: i + 1, ...dict.get(l.jp) }] : [],
    );
  }, [versions, all, lines]);
  const chosen = lines.filter(
    (l) => preview?.good.has(l.id) && !skip.includes(l.id),
  );
  function update(s: string) {
    report("");
    write(s);
    setRecovery([]);
    repairMode(false);
    setAnswer("");
    warn("");
    setPreview(undefined);
    exclude([
      ...omitted,
      ...lines.filter((l) => l.analysis?.reviewed).map((l) => l.id),
    ]);
    tell("");
    show("");
  }
  function check(s: string, repair = false) {
    update(s);
    try {
      const result = parseAnalysis(s, lines);
      if (result.correctedJson) write(result.correctedJson);
      setPreview(result);
      if (repair) {
        exclude(
          Array.from(
            new Set([
              ...skip,
              ...lines
                .filter(
                  (l) => l.analysis?.reviewed && !incoming?.good.has(l.id),
                )
                .map((l) => l.id),
            ]),
          ),
        );
        return;
      }
      exclude(
        lines
          .filter(
            (l, i) =>
              l.analysis?.reviewed ||
              (omitted.includes(l.id) && !result.good.has(l.id)) ||
              (!visibleStage.has(l.id) &&
                !target.includes(i + 1) &&
                result.good.has(l.id)),
          )
          .map((l) => l.id),
      );
    } catch (e) {
      if (e instanceof SyntaxError) setRecovery(recoverRows(s));
      tell(
        e instanceof SyntaxError
          ? "JSON 不完整或格式有误，请检查结尾或提取完整条目。"
          : (e as Error).message,
      );
    }
  }
  async function copy(numbers: number[], fix = false) {
    let text = promptFor(lines, numbers, depth);
    if (fix) {
      repairMode(true);
      warn("");
      const problems = numbers.map((n) => {
        const error = incoming?.errors.find((e) => e.id === lines[n - 1].id);
        return error
          ? error.message + "（" + error.location.field + "）"
          : "第 " + n + " 句 · 未返回";
      });
      text +=
        "\n仅重新生成以上指定编号的完整条目，请修复这些问题：\n" +
        problems.join("\n");
    }
    try {
      await navigator.clipboard.writeText(text);
      show("");
      tell(
        "已复制 " +
          numbers.length +
          " 句的解析任务。" +
          (fix ? "请在补答框粘贴修复结果。" : ""),
      );
    } catch {
      show(text);
      tell("浏览器未允许复制，请手动复制下方提示词。");
    }
  }
  function storeDraft(next: Map<string, Analysis>, ignored: string[]) {
    localStorage.setItem(
      draftKey,
      JSON.stringify({
        depth,
        scope,

        repeat,

        omitted: ignored,
        rows: Array.from(next, ([id, analysis]) => ({ id, analysis })),
      }),
    );
  }
  function accumulate() {
    if (!preview) return;
    const next = new Map(
      chosen
        .filter((l) => explicit.has(l.id))
        .map((l) => [l.id, explicit.get(l.id)!]),
    );
    const ignored = skip.filter((id) => repeated.has(id));
    omit(ignored);
    stage(next);
    update("");
    exclude([
      ...ignored,
      ...lines.filter((l) => l.analysis?.reviewed).map((l) => l.id),
    ]);
    try {
      storeDraft(next, ignored);
      setTemporary(false);
      tell("已暂存到此浏览器，关闭后可继续。");
    } catch {
      setTemporary(true);
      tell("浏览器存储空间不足，暂存仅在本窗口有效。");
    }
    ref.current?.scrollTo(0, 0);
  }
  function forget() {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      return false;
    }
    return true;
  }
  async function apply() {
    if (saving || !preview || !chosen.length) return;
    if (
      chosen.some((l) => l.analysis?.reviewed) &&
      !(await ask(
        "覆盖人工精读",
        "确认覆盖",
        "所选歌词包含手动修改，确定覆盖吗？",
      ))
    )
      return;
    const ids = new Set(chosen.map((l) => l.id));
    setSaving(true);
    try {
      const ok = await save(
        all.map((l) =>
          ids.has(l.id)
            ? applyAnalysis(l, preview.good.get(l.id)!, keep, ruby)
            : l,
        ),
      );
      if (!ok) throw Error();
      const leftover = new Map(
        [...staged].filter(([id]) => !ids.has(id) && !visibleStage.has(id)),
      );
      if (leftover.size) {
        try {
          storeDraft(leftover, omitted);
        } catch {
          stage(leftover);
          update("");
          setTemporary(true);
          tell("精读已应用，其他草稿暂时只能保留在当前窗口。");
          return;
        }
      } else forget();
      close();
    } catch {
      tell("保存失败，请先导出曲库备份。草稿仍保留。");
    } finally {
      setSaving(false);
    }
  }
  async function cancel() {
    if (
      !saving &&
      (!temporary ||
        (await ask("放弃临时草稿", "放弃草稿", "关闭会放弃临时草稿，继续吗？")))
    )
      close();
  }
  return (
    <dialog
      ref={ref}
      className="analysisDialog"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <div className="row">
        <h3>整曲 AI 解析</h3>
        <button aria-label="关闭解析" onClick={cancel}>
          <X />
        </button>
      </div>
      <ol className="analysisSteps" aria-label="解析流程">
        {["方式与范围", "解析歌词", "校验预览", "应用结果"].map((step, i) => (
          <li
            key={step}
            aria-current={
              i === (saving ? 3 : preview ? 2 : busy || raw ? 1 : 0)
                ? "step"
                : undefined
            }
          >
            {step}
          </li>
        ))}
      </ol>
      {busy && (
        <div className="draftInfo" role="status">
          DeepSeek 正在解析，请稍候…{" "}
          <button onClick={() => task.current?.abort()}>停止解析</button>
        </div>
      )}
      <div inert={busy}>
        <div className="tools">
          <button disabled={!applied.length} onClick={exportApplied}>
            <Download />
            导出精读 JSON
          </button>
        </div>
        {staged.size > 0 && (
          <div className="draftInfo">
            <small>
              已暂存 {staged.size} 句 ·{" "}
              {temporary ? "仅本窗口" : "本机草稿，尚未应用"}
            </small>
            <button
              className="link"
              onClick={async () => {
                if (
                  await ask(
                    "清空解析暂存",
                    "清空暂存",
                    "清空本版本暂存？已应用的精读不受影响。",
                  )
                ) {
                  if (!forget() && !temporary)
                    return tell("无法清除本机草稿。");
                  stage(new Map());
                  omit([]);
                  setTemporary(false);
                  update(raw);
                  exclude(
                    lines.filter((l) => l.analysis?.reviewed).map((l) => l.id),
                  );
                }
              }}
            >
              清空暂存
            </button>
          </div>
        )}
        <section>
          <div className="studyTabs">
            <button
              aria-pressed={!api}
              className={!api ? "active" : ""}
              onClick={() => setApi(false)}
            >
              手动导入
            </button>
            <button
              aria-pressed={api}
              className={api ? "active" : ""}
              onClick={() => setApi(true)}
            >
              DeepSeek API
            </button>
          </div>
          <div className="tools">
            <select
              aria-label="解析范围"
              value={scope}
              onChange={(e) => {
                setScope(e.target.value);
                update(raw);
              }}
            >
              {["整首", "未解析"].map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
            <select
              aria-label="解析深度"
              value={depth}
              onChange={(e) => setDepth(e.target.value)}
            >
              {["快速", "标准", "深度"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            {!api && (
              <button disabled={!target.length} onClick={() => copy(target)}>
                <Copy size={15} />
                复制提示词 · {target.length} 句
              </button>
            )}
          </div>
          <div className="batchOptions">
            <label>
              <input
                type="checkbox"
                checked={repeat}
                onChange={(e) => {
                  reuse(e.target.checked);
                  repairMode(false);
                }}
              />{" "}
              自动复用相同歌词（仅未解析句）
            </label>
          </div>
          <small>
            全曲日文上下文 · 待解析 {pending.length} 句
            {duplicates ? " · 可复用 " + duplicates + " 句" : ""}
          </small>
          {api ? (
            <div className="deepRead">
              <b>{profile.model}</b>
              <SettingsButton inline />
              {!profile.key && (
                <small>请先在设置中填写 DeepSeek API Key。</small>
              )}
              <small>
                点击后将整首日文歌词发给
                DeepSeek，单次请求可能计费。不发送视频、笔记或个人记录。
              </small>
              <div className="tools">
                <button
                  className="primary"
                  disabled={
                    !target.length ||
                    !profile.key.trim() ||
                    !["deepseek-flash", "deepseek-v4-pro"].includes(
                      profile.model,
                    )
                  }
                  onClick={() => requestAnalysis()}
                >
                  开始解析 · {target.length} 句
                </button>
              </div>
              {status && <small role="status">{status}</small>}
            </div>
          ) : (
            <small>复制提示词后粘贴到你使用的 AI。网站不会自动发送。</small>
          )}
          {fallback && (
            <textarea
              readOnly
              value={fallback}
              onFocus={(e) => e.target.select()}
            />
          )}
        </section>
        <section hidden={api && !raw}>
          <b>{api ? "返回结果 · 自动校验" : "粘贴结果或选择 JSON 文件"}</b>
          <textarea
            aria-label="AI 解析结果"
            placeholder='粘贴 AI 返回的 {"lines":[…]}，支持 Markdown 代码块'
            value={raw}
            onChange={(e) => update(e.target.value)}
          />
          <input
            hidden
            type="file"
            accept=".json,.txt,application/json"
            ref={file}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                try {
                  check(await f.text());
                } catch {
                  tell("文件读取失败");
                }
            }}
          />
          <div className="tools">
            <button onClick={() => file.current?.click()}>
              <FileUp size={15} />
              选择文件
            </button>
            <button disabled={!raw.trim()} onClick={() => check(raw)}>
              校验并预览
            </button>
            {!!recovery.length && (
              <button
                onClick={() =>
                  check(JSON.stringify({ lines: recovery }, null, 2))
                }
              >
                提取完整条目 · {recovery.length} 句
              </button>
            )}
            {!!reusable.length && (
              <button
                onClick={() => {
                  setScope("未解析");

                  check(JSON.stringify({ lines: reusable }));
                  exclude(
                    lines.filter((l) => l.analysis?.reviewed).map((l) => l.id),
                  );
                }}
              >
                复用其他版本 · {reusable.length} 句
              </button>
            )}
          </div>
        </section>
        {msg && <p role="status">{msg}</p>}
        {preview && (
          <section>
            <b>
              校验通过 {preview.good.size} 句 · 异常 {preview.errors.length} 项
            </b>
            {!!incoming?.grammarFixed && (
              <small role="status">
                已将 {incoming.grammarFixed} 处缺值的 grammar 补为空数组
                []，请核对后再应用。
              </small>
            )}
            {!!incoming?.spacingFixed.length && (
              <small>
                已按歌词原文自动还原空格 · 第 {incoming.spacingFixed.join("、")}{" "}
                句
              </small>
            )}
            {incoming && missing.length > 0 && (
              <small>未返回 · 第 {missing.join("、")} 句</small>
            )}
            {preview.errors.length > 0 && (
              <div className="aiErrors">
                {preview.errors.map((e) => (
                  <AnalysisIssue
                    key={e.index}
                    issue={e}
                    repair={(row) => {
                      if (!incoming) return;
                      const rows = incoming.rows.slice();
                      rows[e.index] = row;
                      check(JSON.stringify({ lines: rows }, null, 2), true);
                    }}
                  />
                ))}
              </div>
            )}
            {incoming?.good.size &&
            chosen.some((l) => incoming.good.has(l.id)) ? (
              <button onClick={accumulate}>暂存已选结果</button>
            ) : null}
            {api && incoming && remaining.length > 0 && (
              <button
                disabled={!profile.key.trim()}
                onClick={() => requestAnalysis(true)}
              >
                DeepSeek 补答 · {remaining.length} 句（另发一次请求）
              </button>
            )}
            {incoming && remaining.length > 0 && (
              <button onClick={() => copy(remaining, true)}>
                复制缺失及异常句提示词 · {remaining.length} 句
              </button>
            )}
            {repairing && incoming && remaining.length > 0 && (
              <div className="repairBox">
                <b>补答 · 第 {remaining.join("、")} 句</b>
                <small>
                  只合并此次缺失或异常的编号，保留已通过的句子和勾选状态。
                </small>
                <textarea
                  aria-label="补答 JSON"
                  placeholder="粘贴 AI 补答"
                  value={answer}
                  onChange={(e) => {
                    setAnswer(e.target.value);
                    warn("");
                  }}
                />
                {repairError && <small role="alert">{repairError}</small>}
                <button
                  disabled={!answer.trim()}
                  onClick={() => {
                    try {
                      check(
                        mergeRepairs(lines, incoming.rows, remaining, answer),
                        true,
                      );
                    } catch (e) {
                      warn(
                        e instanceof SyntaxError
                          ? "补答 JSON 不完整，请重新粘贴。"
                          : (e as Error).message,
                      );
                    }
                  }}
                >
                  合并补答并校验
                </button>
              </div>
            )}
            <small>
              手动编辑的内容和请求范围外的返回条目默认不选。请核对重复句语境。
            </small>
            {preview.good.size > 1 && (
              <div className="tools selectionTools">
                <small>
                  已选 {chosen.length} / {preview.good.size} 句
                </small>
                <button
                  onClick={() =>
                    exclude(
                      lines
                        .filter((l) => l.analysis?.reviewed)
                        .map((l) => l.id),
                    )
                  }
                >
                  跳过手动编辑的内容
                </button>
                <button onClick={() => exclude([...preview.good.keys()])}>
                  取消全选
                </button>
              </div>
            )}
            <div className="aiPreview">
              {lines.map((l, i) => {
                const a = preview.good.get(l.id);
                if (!a) return null;
                return (
                  <div key={l.id}>
                    <input
                      type="checkbox"
                      aria-label={"应用第 " + (i + 1) + " 句"}
                      checked={!skip.includes(l.id)}
                      onChange={(e) =>
                        exclude(
                          e.target.checked
                            ? skip.filter((id) => id !== l.id)
                            : [...skip, l.id],
                        )
                      }
                    />
                    <details>
                      <summary>
                        {i + 1}　{l.jp}{" "}
                        {l.analysis?.reviewed
                          ? " · 默认保留手动修改"
                          : repeated.has(l.id)
                            ? " · 重复复用"
                            : staged.has(l.id) && !incoming?.good.has(l.id)
                              ? " · 暂存"
                              : l.analysis
                                ? " · 更新"
                                : ""}
                      </summary>
                      <p>{a.zh}</p>
                      {keep && l.zh && l.zh !== a.zh && (
                        <small>保留原译 · {l.zh}</small>
                      )}
                      {ruby &&
                        (l.kana ||
                          l.ruby?.some(
                            (r) => r.source !== "ai" || r.beats?.length,
                          )) && (
                          <small>
                            已有校对或文件读音优先，实际字幕可能与下方建议不同。
                          </small>
                        )}
                      {a.words.map(([s, r, b, p, m, c, f], j) => (
                        <small key={j}>
                          {s}（{r}） · {b} {p} · {m} {c !== m ? c : ""} {f}
                        </small>
                      ))}
                      <p>
                        {a.structure} {a.summary}
                      </p>
                      {a.grammar.map(([p, m], j) => (
                        <p key={j}>
                          {p}　{m}
                        </p>
                      ))}
                    </details>
                  </div>
                );
              })}
            </div>
            <label>
              <input
                type="checkbox"
                checked={keep}
                onChange={(e) => preserve(e.target.checked)}
              />{" "}
              保留已有中文翻译
            </label>
            <label>
              <input
                type="checkbox"
                checked={ruby}
                onChange={(e) => annotate(e.target.checked)}
              />{" "}
              应用 AI 汉字注音
            </label>
            <small>
              保留手动和文件注音、整句假名、分拍、时间轴与学习记录。校验无法保证读音或语义正确。
            </small>
            <button
              className="primary"
              disabled={saving || !chosen.length}
              onClick={apply}
            >
              应用到当前版本 · {chosen.length} 句
            </button>
          </section>
        )}
      </div>
    </dialog>
  );
}

function AnalysisIssue({
  issue,
  repair,
}: {
  issue: ReturnType<typeof parseAnalysis>["errors"][number];
  repair: (row: unknown) => void;
}) {
  const [error, warn] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const { line, field } = issue.location;
  const original = JSON.stringify(issue.row, null, 2);
  const [changed, setChanged] = useState(false);
  function locate() {
    const box = input.current;
    if (!box || !box.closest("details")?.open) return;
    const css = getComputedStyle(box);
    const height = parseFloat(css.lineHeight);
    const top = parseFloat(css.paddingTop) + (line - 1) * height;
    box.style.backgroundImage =
      "linear-gradient(transparent " +
      top +
      "px, #79452c " +
      top +
      "px " +
      (top + height) +
      "px, transparent " +
      (top + height) +
      "px)";
    box.scrollTop = top - (box.clientHeight - height) / 2;
    box.scrollLeft = 0;
    box.scrollIntoView({ block: "nearest" });
  }
  useEffect(() => {
    setChanged(false);
    locate();
  }, [original, line]);
  const row = issue.row as Partial<Analysis> | null;
  const joined = Array.isArray(row?.words)
    ? row.words.map((w) => (Array.isArray(w) ? w[0] : "")).join("")
    : undefined;
  const actual = row?.jp === issue.expected ? joined : row?.jp;
  const expected = Array.from(issue.expected ?? "");
  const received = typeof actual === "string" ? Array.from(actual) : [];
  let at = 0;
  while (at < expected.length && expected[at] === received[at]) at++;
  const visible = (s: string) =>
    s.replaceAll(" ", "·").replaceAll("　", "□").replaceAll("\t", "⇥");
  const diff =
    typeof actual === "string" &&
    issue.expected !== undefined &&
    actual !== issue.expected;
  function compare(chars: string[]) {
    return (
      <code>
        {visible(chars.slice(0, at).join(""))}
        <mark>{visible(chars[at] ?? "结尾")}</mark>
        {visible(chars.slice(at + 1).join(""))}
      </code>
    );
  }
  return (
    <details
      className="analysisIssue"
      onToggle={(e) => {
        if (e.currentTarget.open && !changed) locate();
      }}
    >
      <summary>{issue.message}</summary>
      <p>
        歌词原文　{diff ? compare(expected) : (issue.expected ?? "无对应歌词")}
      </p>
      <p>
        返回原文　
        {typeof row?.jp === "string" ? visible(row.jp) : "缺失或格式错误"}
      </p>
      {joined !== undefined && <p>分词拼接　{visible(joined)}</p>}
      {diff && (
        <>
          <p>首处差异 · 第 {at + 1} 个字符</p>
          {compare(received)}
          <small>· 表示半角空格，□ 表示全角空格。</small>
        </>
      )}
      <small>
        {changed ? (
          "已修改，请重新校验定位。"
        ) : (
          <>
            异常位置 · 第 {line} 行 · {field}{" "}
            <button className="link" onClick={locate}>
              定位
            </button>
          </>
        )}
      </small>
      <textarea
        key={original}
        wrap="off"
        spellCheck={false}
        onChange={(e) => {
          const dirty = e.currentTarget.value !== original;
          setChanged(dirty);
          if (dirty) e.currentTarget.style.backgroundImage = "none";
          else locate();
        }}
        aria-label={"异常条目 " + (issue.index + 1)}
        ref={input}
        defaultValue={original}
      />
      {error && <p role="alert">{error}</p>}
      <button
        onClick={() => {
          try {
            repair(JSON.parse(prepareAnalysisJson(input.current!.value).json));
            warn("");
          } catch {
            warn("本条 JSON 格式有误，请检查引号和逗号。");
          }
        }}
      >
        替换并重新校验
      </button>
    </details>
  );
}
