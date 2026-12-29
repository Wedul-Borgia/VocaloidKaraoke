import type { DailyPlan } from "../../domain/daily";
export function practiceHint(
  {
    words,
    sentences,
    reviewed,
  }: Pick<DailyPlan, "words" | "sentences" | "reviewed">,
  resume: boolean,
) {
  const items = [
    words.length && words.length + " 处生词",
    sentences.length && sentences.length + " 句歌词",
  ].filter(Boolean);
  if (items.length)
    return { text: "这轮一起复习 " + items.join("、") + " 吧。", start: true };
  if (reviewed)
    return { text: "今天已复习 " + reviewed + " 项，辛苦啦！", start: false };
  return {
    text: resume
      ? "欢迎回来！接着上次的地方唱吧。"
      : "准备好了吗？先听一句，再跟我唱吧。",
    start: false,
  };
}
