import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowUp,
  MessageCircle,
  Music2,
  RotateCcw,
  Sparkles,
  Square,
} from "lucide-react";
import { Modal } from "../../components/Modal";
import { requestStudy, type ChatTurn } from "../../browser/api";
import { useProfile } from "../settings/ai-profile";
import { SettingsButton } from "../settings/Settings";
import { useCompanion, useDesktop } from "./useCompanion";
import "./chat.css";

type Context = { lyric?: string; word?: string };
type Props = Context & {
  home?: boolean;
  name: string;
  close: () => void;
  react?: () => void;
};
const problems: Record<string, string> = {
  key: "密钥无效或没有权限，请检查 DeepSeek 设置。",
  balance: "DeepSeek 账户余额不足。",
  limit: "请求太频繁，请稍后再试。",
  input: "请检查问题长度和 DeepSeek 模型设置。",
  format: "没有收到可显示的回答，请重新发送。",
  timeout: "等待回答超时，请稍后再试。",
};
const failed = "暂时无法连接 DeepSeek，请检查网络或本机服务。";
type Reply = ChatTurn & { truncated: boolean };

export function ChatEntry({
  lyric,
  word,
  place,
  react,
}: Context & { place: "home" | "practice" | "word"; react?: () => void }) {
  const wide = useDesktop();
  const { model, prefs } = useCompanion(false);
  const [context, setContext] = useState<Context>();
  const visible =
    wide &&
    !!model &&
    !prefs.hidden &&
    (place !== "practice" || prefs.stage !== "off");
  useEffect(() => {
    if (!visible) setContext(undefined);
  }, [visible]);
  if (!visible) return null;
  return (
    <>
      <button
        className={
          place === "home"
            ? "companionButton chatEntry"
            : place === "practice"
              ? "link chatEntry"
              : "studyAsk chatEntry"
        }
        aria-haspopup="dialog"
        title="使用 DeepSeek 对话"
        onClick={() => setContext({ lyric, word })}
      >
        <MessageCircle />问 {model.name}
      </button>
      {context && (
        <CompanionChat
          {...context}
          name={model.name}
          home={place === "home"}
          react={react}
          close={() => setContext(undefined)}
        />
      )}
    </>
  );
}

export function CompanionChat({
  lyric,
  word,
  name,
  close,
  react,
  home,
}: Props) {
  const [profile] = useProfile("DeepSeek");
  const [turns, setTurns] = useState<Reply[]>([]);
  const [text, setText] = useState("");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [include, setInclude] = useState(!!lyric && lyric.length <= 800);
  const input = useRef<HTMLTextAreaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const selected =
    include && word && word.length <= 100 && lyric?.includes(word)
      ? word
      : undefined;
  const prompts = include
    ? [
        selected ? "这个词在句中是什么意思？" : "这句话该怎么理解？",
        "帮我拆解这句的语法。",
        "这句怎么断句和换气？",
      ]
    : ["陪我安排十分钟练习吧。", "怎么练好日语长音？", "今天想和你聊聊天。"];
  useEffect(
    () => () => {
      request.current?.abort();
    },
    [],
  );
  useEffect(() => {
    const log = list.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns, pending, error]);
  function cancel() {
    request.current?.abort();
    request.current = null;
    setPending("");
  }
  function clear() {
    cancel();
    setTurns([]);
    setError("");
    setText("");
    input.current?.focus();
  }
  function fill(value: string) {
    setText(value);
    setError("");
    input.current?.focus();
  }
  async function send() {
    const question = text.trim();
    if (!question || question.length > 600 || !profile.key || request.current)
      return;
    const controller = new AbortController();
    request.current = controller;
    setPending(question);
    setError("");
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(65000),
    ]);
    try {
      const res = await requestStudy(
        {
          mode: "companionChat",
          key: profile.key,
          model: profile.model,
          question,
          history: turns
            .slice(-3)
            .map(({ question, answer }) => ({ question, answer })),
          ...(include ? { lyric, word: selected } : {}),
        },
        signal,
      );
      const data = await res.json();
      if (signal.aborted) throw signal.reason;
      if (!res.ok || typeof data?.answer !== "string" || !data.answer.trim()) {
        setError(
          Object.hasOwn(problems, data?.error) ? problems[data.error] : failed,
        );
        return;
      }
      setTurns((old) =>
        [
          ...old,
          { question, answer: data.answer, truncated: !!data.truncated },
        ].slice(-12),
      );
      setText("");
      react?.();
    } catch {
      if (!controller.signal.aborted)
        setError(signal.aborted ? problems.timeout : failed);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setPending("");
        input.current?.focus();
      }
    }
  }
  return createPortal(
    <Modal
      title={name + " 智能对话"}
      icon={Sparkles}
      className={home ? "companionChat homeChat" : "companionChat"}
      closeLabel="关闭智能对话"
      close={() => {
        cancel();
        close();
      }}
    >
      <div className="chatMeta">
        <span>
          DeepSeek · {profile.model === "deepseek-v4-pro" ? "V4 Pro" : "Flash"}
        </span>
        <button
          className="link"
          onClick={clear}
          disabled={!turns.length && !text && !pending}
        >
          <RotateCcw />
          清空
        </button>
      </div>
      {lyric && (
        <div className="chatContext">
          <label>
            <input
              type="checkbox"
              checked={include}
              disabled={!!pending || !!turns.length || lyric.length > 800}
              onChange={(e) => setInclude(e.target.checked)}
            />
            {lyric.length > 800
              ? "本句过长，不会附上"
              : selected
                ? "附上本句和选词「" + selected + "」"
                : "附上这句歌词"}
          </label>
          <div lang="ja">{lyric}</div>
          {!!turns.length && <small>本轮选项已锁定，清空对话后可更改。</small>}
        </div>
      )}
      <div
        className="chatLog"
        ref={list}
        role="log"
        aria-label="对话记录"
        aria-live="polite"
      >
        {!turns.length && !pending && (
          <div className="chatWelcome">
            <strong>
              <Music2 />
              {include ? "想从哪里开始？" : "今天想聊点什么？"}
            </strong>
            <p>
              {include
                ? "可以问我读音、句意，或一起找出适合换气的地方。"
                : "可以聊日语、练歌，也可以说说今天的心情。"}
            </p>
            <div className="chatPrompts">
              {prompts.map((prompt) => (
                <button key={prompt} onClick={() => fill(prompt)}>
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map(({ question, answer, truncated }, i) => (
          <div key={i} className="chatTurn">
            <p className="chatUser">{question}</p>
            <div className="chatReply">
              <strong>
                <Sparkles />
                {name}
              </strong>
              <p>{answer}</p>
              {truncated && <small>回答已截断，可追问其中一部分。</small>}
            </div>
          </div>
        ))}
        {pending && (
          <div className="chatTurn">
            <p className="chatUser">{pending}</p>
            <span className="chatWaiting" role="status">
              {name} 正在回复…
            </span>
          </div>
        )}
      </div>
      {!profile.key || error ? (
        <div className="chatIssue">
          <span role={error ? "alert" : "status"}>
            {error || "请先在设置中保存 DeepSeek 密钥。本地问答仍可使用。"}
          </span>
          <SettingsButton inline />
        </div>
      ) : null}
      <div className="chatComposer">
        <textarea
          aria-label="对话内容"
          maxLength={600}
          rows={2}
          ref={input}
          value={pending ? "" : text}
          readOnly={!!pending}
          placeholder={
            pending
              ? "正在等待回复…"
              : turns.length
                ? "继续追问…"
                : "输入问题或点选上面的建议…"
          }
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.key !== "Enter" || e.shiftKey)
              return;
            e.preventDefault();
            if (!e.repeat) void send();
          }}
        />
        <div>
          <span>{pending ? "" : text.length + " / 600"}</span>
          {pending ? (
            <button onClick={cancel}>
              <Square />
              停止生成
            </button>
          ) : (
            <button
              className="primary"
              disabled={!profile.key || !text.trim()}
              onClick={() => void send()}
            >
              <ArrowUp />
              {error ? "重新发送" : "发送"}
            </button>
          )}
        </div>
      </div>
      <small className="chatNotice">
        发送至 DeepSeek，可能计费。只附勾选内容和最近 3
        轮对话。关闭即清空。Enter 发送，Shift + Enter 换行。
      </small>
    </Modal>,
    document.body,
  );
}
