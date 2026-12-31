import {coachPlan} from "../domain/coach";
import {CoachAdvice} from "../features/companion/CoachAdvice";
import { useEffect, useMemo, useState } from "react";
import {
  CalendarCheck2,
  ChevronDown,
  Play,
  Check,
  BookOpen,
  AudioLines,
} from "lucide-react";
import { localDay, dailyPlan, type DailyPlan } from "../domain/daily";
import type { LineRef } from "../domain/types";
import "./daily.css";

export type DailyProps = {
  lines: LineRef[];
  minutes: number;
  setMinutes: (minutes: number) => void;
  startDaily: (plan: DailyPlan) => void;
};

function useToday() {
  const [day, setDay] = useState(() => localDay(Date.now()));
  useEffect(() => {
    let timer: number;
    function refresh() {
      clearTimeout(timer);
      const now = new Date();
      setDay(localDay(now.getTime()));
      const end = new Date(now);
      end.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, end.getTime() - now.getTime() + 50);
    }
    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return day;
}

export function useDailyPlan({ lines, minutes }: DailyProps) {
  const day = useToday();
  const plan = useMemo(
    () => dailyPlan(lines, minutes, day),
    [lines, minutes, day],
  );
  return { day, plan };
}
export function DailyPractice({
  lines,
  day,
  plan,
  minutes,
  setMinutes,
  startDaily,
}: DailyProps & ReturnType<typeof useDailyPlan>) {
  const {
    words,
    sentences,
    seconds,
    reviewed,
    preview: chosen,
    next,
    due,
  } = plan;
  const songs = new Set(sentences.map((x) => x.s.id));
  const [open, setOpen] = useState(false);
  const nextLabel =
    next === day + 1
      ? "明天"
      : Number.isFinite(next)
        ? next - day + " 天后"
        : "";
  const ready = chosen.length > 0;
  const [coachOpen, showCoach] = useState(false);
  return (
    <section className="dailyPractice" aria-label="今日练习">
      <div className="dailyBar">
        <div className="dailyHeader">
          <h2>
            <CalendarCheck2 />
            今日练习
          </h2>
          {reviewed > 0 && (
            <span>
              <Check />
              {reviewed} 项已复习
            </span>
          )}
        </div>
        {ready ? (
          <>
            <div className="dailyLoad" aria-live="polite">
              <strong>
                生词 {words.length} 处 <i /> 歌词 {sentences.length} 句
              </strong>
              <button
                className="link"
                aria-expanded={open}
                aria-controls="dailyList"
                onClick={() => setOpen(!open)}
              >
                {seconds < 60
                  ? "不到 1 分钟"
                  : "约 " + Math.ceil(seconds / 60) + " 分钟"}{" "}
                · {open ? "收起清单" : "查看清单"}
                <ChevronDown />
              </button>
            </div>
            <div className="dailyBudget" role="group" aria-label="计划时长">
              {[5, 10, 15, 30].map((n) => (
                <button
                  key={n}
                  aria-label={n + " 分钟"}
                  aria-pressed={minutes === n}
                  onClick={() => setMinutes(n)}
                >
                  {n}
                </button>
              ))}
              <span>分钟</span>
            </div>
            <button
              className="primary dailyStart"
              onClick={() => startDaily(plan)}
            >
              <Play fill="currentColor" />
              开始今日练习
            </button>
          </>
        ) : (
          <p>
            {nextLabel
              ? (reviewed ? "本次复习已完成。" : "今天暂无到期内容。") +
                "下次复习在" +
                nextLabel +
                "。"
              : "收藏生词或给歌词自评后，这里会自动安排复习。"}
          </p>
        )}
      </div>
      <details className="practiceCoach" onToggle={e=>showCoach(e.currentTarget.open)}>
        <summary>私人练歌教练</summary>
        {coachOpen && <DailyCoach key={day+":"+minutes} {...{plan,lines,day,minutes,startDaily}} />}
      </details>
      {ready && (
        <div className="dailyList" id="dailyList" hidden={!open}>
          <div className="dailyMeta">
            <strong>
              到期 {due} 项 · 本轮 {chosen.length} 项
              {songs.size > 0 && " · 复唱 " + songs.size + " 首"}
            </strong>
            <span>
              {words.length > 0 && sentences.length > 0
                ? "先复习生词，再按歌曲练唱。"
                : ""}
              易错和逾期内容优先。
            </span>
          </div>
          {open && (
            <ol>
              {chosen.map(({ source: row, reason }, i) => {
                const term = "term" in row ? row.term : undefined;
                return (
                  <li key={i}>
                    {term ? <BookOpen /> : <AudioLines />}
                    <div>
                      <strong lang="ja">{term?.surface || row.l.jp}</strong>
                      <small>
                        {row.s.name} · {row.v.label}
                      </small>
                    </div>
                    <span>{reason}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
}


function DailyCoach({plan,lines,day,minutes,startDaily}:Omit<DailyProps,"setMinutes"> & {day:number;plan:DailyPlan}) {
  const {choices,summary,question}=useMemo(()=>coachPlan(plan,lines,day,minutes),[plan,lines,day,minutes]);
  const [index,pick]=useState(0);
  const choice=choices[index] ?? choices[0];
  if(!choice) return <p>先导入带起止时间的歌词，或收藏一个生词，就可以开始练习。</p>;
  return <>
    <div className="coachChoices" role="group" aria-label="选择练习方案">
      {choices.map((item,i)=><button key={item.name} aria-pressed={choice===item}
        onClick={()=>pick(i)}>{item.name} · {item.plan.preview.length}</button>)}
    </div>
    <p>{choice.tip}</p>
    <small>本轮约 {Math.ceil(choice.plan.seconds/60)} 分钟 · {choice.plan.preview.slice(0,3).map(({source})=>
      "term" in source ? source.term.surface : source.l.jp).join(" / ")}{choice.plan.preview.length>3?" …":""}</small>
    <CoachAdvice {...{question,summary}} options={choices.length} onPick={pick}/>
    <button className="primary" onClick={()=>startDaily(choice.plan)}>开始{choice.name}</button>
  </>;
}
