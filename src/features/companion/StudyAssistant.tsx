import { CompanionChat } from "./CompanionChat";
import { useEffect, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { MessagesSquare, Sparkles, Volume2, X } from "lucide-react";
import { describe } from "../../domain/reading/study";
import type { Line, Token } from "../../domain/types";
import { lineAdvice, studyWord } from "./advice";
import { useCompanion, useDesktop } from "./useCompanion";

type Props = {
  line: Line;
  choices: Token[];
  openWord: (token: Token) => void;
  listen: () => void;
  hold: (active: boolean) => void;
};
export function StudyAssistant({
  line,
  choices,
  openWord,
  listen,
  hold,
}: Props) {
  const wide = useDesktop();
  const { model, prefs } = useCompanion(wide);
  const [chat, setChat] = useState(false);
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState<"meaning" | "grammar" | "word">("meaning");
  const active = wide && !!model && !prefs.hidden;
  function toggle(value: boolean) {
    setOpen(value);
    hold(value);
  }
  useEffect(() => {
    if (!active && (open || chat)) {
      setChat(false);
      setOpen(false);
      hold(false);
    }
  }, [active, open, chat, hold]);
  if (!active) return null;
  const token =
    topic === "word"
      ? studyWord(line, choices, (t) => describe(t).base)
      : undefined;
  const entry = token && describe(token);
  const stored =
    entry &&
    line.terms?.find(
      (t) => t.surface === entry.surface && t.base === entry.base,
    );
  const reply =
    topic !== "word"
      ? lineAdvice(line)[topic]
      : entry
        ? [
            entry.surface,
            entry.reading,
            stored?.meaning ||
              entry.meaning ||
              "打开词卡，听听它在原句里的读音。",
          ]
            .filter(Boolean)
            .join(" · ")
        : "这句还没有可试听的分词，先听整句吧。";
  return (
    <>
      {chat && (
        <CompanionChat
          name={model.name}
          lyric={line.jp}
          close={() => {
            setChat(false);
            hold(false);
          }}
        />
      )}
      <Popover.Root open={open} onOpenChange={toggle}>
        <Popover.Trigger
          className="studyAsk"
          aria-label="学习助手"
          title="学习助手"
        >
          <MessagesSquare />
          <span>学习助手</span>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content
            className="studyBubble"
            align="end"
            side="bottom"
            sideOffset={8}
            collisionPadding={14}
            aria-label="本句学习助手"
          >
            <Popover.Close className="dismissHint" aria-label="关闭学习助手">
              <X />
            </Popover.Close>
            <strong>
              <Sparkles />
              {model.name}
            </strong>
            <div className="dialogueLine" lang="ja">
              {line.jp}
            </div>
            <div className="hintTopics" role="group" aria-label="问问伴侣">
              {(["meaning", "grammar", "word"] as const).map((key, i) => (
                <button
                  key={key}
                  aria-pressed={key === topic}
                  onClick={() => setTopic(key)}
                >
                  {["什么意思", "语法要点", "先听哪个词"][i]}
                </button>
              ))}
            </div>
            <p aria-live="polite">{reply}</p>
            <button
              className="askListen"
              onClick={() => {
                toggle(false);
                if (token) openWord(token);
                else listen();
              }}
            >
              <Volume2 />
              {token ? "试听「" + token[0] + "」" : "试听这句"}
            </button>
            <button
              className="askListen askChat"
              onClick={() => {
                setOpen(false);
                setChat(true);
              }}
            >
              <Sparkles />
              智能对话
            </button>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
    </>
  );
}
