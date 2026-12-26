import { useConfirm } from "@/components/ui/confirm";
import { requestStudy } from "../../browser/api";
import { useEffect, useRef, useState } from "react";
import type { Line } from "../../domain/model.ts";
import { clock } from "../../domain/model.ts";
type Answer = { meaning: string; grammar: string; example: string };
const modes = ["本地词典", "Ollama", "OpenAI", "DeepSeek", "Gemini"];
import { getProfile, useProfile } from "../settings/ai-profile";
let last = "本地词典";
const errors: Record<string, string> = {
  key: "密钥无效或当前模型未授权。",
  limit: "请求受限，请检查额度或稍后重试。",
  input: "请检查模型、密钥及歌词长度。",
  format: "模型返回的格式或条数不符，请重试或更换支持 JSON 的模型。",
  provider: "无法完成分析。请检查网络、模型名称或本机 Ollama 服务。",
};
async function cacheKey(data: object) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return (
    "uta.analysis.v1." +
    Array.from(new Uint8Array(hash), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("")
  );
}
export function reviewProfile() {
  const profile = getProfile(last);
  return profile?.model.trim() && (last === "Ollama" || profile.key.trim())
    ? { ...profile, provider: last }
    : null;
}
export function StudyAI({
  openSong,
  pause,
  options,
  chooseWord,
  lines,
  focus,
  word,
  request,
  jump,
}: {
  openSong: () => void;
  options: string[];
  chooseWord: (s: string) => void;
  pause: () => void;
  lines: Line[];
  focus: Line;
  word: string;
  request: number;
  jump: (l: Line) => void;
}) {
  const ask = useConfirm();

  const [provider, choose] = useState(last),
    [profile, set] = useProfile(provider);
  const [scope, select] = useState("本句"),
    [msg, say] = useState(""),
    [busy, run] = useState(false);
  const [answers, update] = useState<{ l: Line; answer: Answer }[]>([]);
  const ref = useRef<AbortController | null>(null);
  const local = provider === "Ollama",
    off = provider === modes[0];
  useEffect(() => {
    if (request) select("单词");
  }, [request]);
  const target = scope === "单词" ? word : "";
  const selected =
    scope === "整首" ? lines.filter((l) => l.jp.trim()) : [focus];
  function reset() {
    ref.current?.abort();
    ref.current = null;
    run(false);
    say("");
    update([]);
  }
  useEffect(() => {
    reset();
    return () => ref.current?.abort();
  }, [
    scope === "整首" ? lines.map((l) => l.jp).join("\n") : focus.id + focus.jp,
    target,
    scope,
    provider,
  ]);
  function edit(value: typeof profile) {
    reset();
    set(value);
  }
  async function start() {
    pause();
    reset();
    const token = new AbortController();
    ref.current = token;
    run(true);
    let cached = 0,
      written = true;
    try {
      const group = selected;
      const request = {
        provider,
        model: profile.model.trim(),
        lines: group.map((l) => l.jp),
        target,
      };
      const id = await cacheKey(request);
      token.signal.throwIfAborted();
      let items: Answer[] | undefined;
      try {
        items = JSON.parse(localStorage.getItem(id) || "null") || undefined;
      } catch {}
      if (items) cached += items.length;
      else {
        if (!local && !profile.key.trim())
          throw Error("这部分还没有缓存，请先填写当前平台的 API Key。");
        say("正在分析…");
        const r = await requestStudy(
          {
            ...request,
            key: local ? "" : profile.key.trim(),
          },
          token.signal,
        );
        const data = await r.json();
        if (!r.ok || !Array.isArray(data.items))
          throw Error(errors[data.error] || errors.provider);
        items = data.items;
        try {
          localStorage.setItem(id, JSON.stringify(items));
        } catch {
          written = false;
        }
      }
      token.signal.throwIfAborted();
      const batch = group.map((l, j) => ({ l, answer: items![j] }));
      update(batch);
      say(
        "完成 " +
          selected.length +
          " 句，其中 " +
          cached +
          " 句来自本机缓存。" +
          (written ? "" : "本机空间不足，部分结果未缓存。"),
      );
    } catch (e) {
      if (!token.signal.aborted) say((e as Error).message);
    } finally {
      if (ref.current === token) run(false);
    }
  }
  return (
    <div className="aiStudy">
      <label>
        分析方式
        <select
          value={provider}
          onChange={(e) => {
            const next = e.target.value;
            last = next;
            if (scope === "整首") select("本句");
            choose(next);
          }}
        >
          {modes.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      {off ? (
        <p>默认使用本地词典。切换到「精读」即可学习，不需要密钥。</p>
      ) : (
        <>
          <label>
            模型名称
            <input
              value={profile.model}
              placeholder={
                local
                  ? "填写 ollama list 中已安装的模型"
                  : "填写支持 JSON 输出的模型名称"
              }
              onChange={(e) => edit({ ...profile, model: e.target.value })}
            />
          </label>
          {!local && (
            <label>
              API Key
              <input
                autoComplete="off"
                type="password"
                value={profile.key}
                placeholder="密钥仅在当前页面内存中使用"
                onChange={(e) => edit({ ...profile, key: e.target.value })}
              />
            </label>
          )}
          <div className="studyTabs">
            {["单词", "本句", "整首"].map((x) => (
              <button
                key={x}
                className={x === scope ? "active" : ""}
                onClick={() => {
                  reset();
                  if (x === "整首" && provider === "DeepSeek") {
                    openSong();
                    return;
                  }
                  select(x);
                }}
              >
                {x}
              </button>
            ))}
          </div>
          {scope === "单词" && (
            <label>
              选择单词
              <select value={word} onChange={(e) => chooseWord(e.target.value)}>
                {options.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          <small>
            {target
              ? "分析「" + target + "」及所在句"
              : scope === "整首"
                ? "当前版本全部 " + selected.length + " 句"
                : "分析当前一句"}
            。最多 1 次请求，缓存命中时跳过。
            {local
              ? "请求发往本机 Ollama，请选择已下载的本地模型。"
              : "点击后将对应日文原文发送到 " +
                provider +
                "，可能产生 API 费用。"}
            回答仅供学习参考。
          </small>
          <div className="tools">
            {busy ? (
              <button
                onClick={() => {
                  ref.current?.abort();
                  say("已停止。");
                }}
              >
                停止分析
              </button>
            ) : (
              <button
                className="primary"
                disabled={
                  !profile.model.trim() || (!target && scope === "单词")
                }
                onClick={start}
              >
                分析{scope}
              </button>
            )}
            {!local && profile.key && (
              <button onClick={() => edit({ ...profile, key: "" })}>
                清除密钥
              </button>
            )}
          </div>
          <small role="status">{msg}</small>
          {answers.map(({ l, answer }) => (
            <article key={l.id}>
              <button className="link" onClick={() => jump(l)}>
                {clock(l.a)}　{l.jp}
              </button>
              <p>{answer.meaning}</p>
              <p>{answer.grammar}</p>
              <small>{answer.example}</small>
            </article>
          ))}
          <button
            className="link"
            onClick={async () => {
              if (
                await ask(
                  "清除分析缓存",
                  "清除缓存",
                  "清除本浏览器的全部 AI 学习缓存？不影响曲库和笔记。",
                )
              ) {
                reset();
                for (const key of Object.keys(localStorage))
                  if (key.startsWith("uta.analysis.v1."))
                    localStorage.removeItem(key);
                say("缓存已清除。");
              }
            }}
          >
            清除分析缓存
          </button>
        </>
      )}
    </div>
  );
}
