import {blank,normalizeAnswer} from "../../domain/japanese";
import {ListeningAnswer} from "./ListeningAnswer";
import { RoundFeedback } from "../companion/Feedback";
import { useState, useRef } from "react";
import {
  BookOpen,
  Check,
  ChevronRight,
  Headphones,
  ListChecks,
  RotateCcw,
  Square,
  Play,
  SkipForward,
} from "lucide-react";
import { Modal } from "../../components/Modal";
import { clock, grades } from "../../domain/model";
import type { Line, LineRef } from "../../domain/types";
import {
  trainingStyles,
  type TrainingStyle,
  trainingTarget,
  trainingSummary,
  trainingWindow,
  type TrainingRound,
} from "../../domain/training";
import { Furigana } from "../reading/Furigana";
import { GuideText, type Guide } from "./TrainingGuide";
import "./training.css";

export function TrainingSetup({
  rows,
  close,
  start,
  song = "",
  grade = "",
  single = false,
  duration = 0,
}: {
  rows: LineRef[];
  close: () => void;
  start: (round: TrainingRound) => void;
  song?: string;
  grade?: string;
  single?: boolean;
  duration?: number;
}) {
  const [songId, selectSong] = useState(
    rows.some(({ s }) => s.id === song) ? song : "",
  );
  const [level, selectLevel] = useState(
    grade ||
      (single && !rows.some(({ l }) => grades.slice(0, 2).includes(l.grade))
        ? "全部歌词"
        : "待复习"),
  );
  const [style, setStyle] = useState<TrainingStyle>("classic");
  const [from, setFrom] = useState(0),
    [to, setTo] = useState(Infinity);
  const [excluded, exclude] = useState(new Set<Line>());
  const [lead, setLead] = useState(2),
    [passes, setPasses] = useState(1),
    [gap, setGap] = useState(1);
  const songs = new Map(rows.map(({ s }) => [s.id, s.name]));
  const candidates = rows.filter(
    ({ s, l }) =>
      (!songId || songId === s.id) &&
      l.jp.trim() &&
      (level === "全部歌词" ||
        level === "指定片段" ||
        (level === "待复习"
          ? l.grade === grades[0] || l.grade === grades[1]
          : l.grade === level)),
  );
  // Keep each player loaded for its whole batch, even if the journal
  // interleaves ratings from multiple versions.
  const byVersion = new Map<string, LineRef[]>();
  for (const row of candidates) {
    if (style === "fill" && !blank(row.l.jp)) continue;
    if (style === "dictation" && !normalizeAnswer(row.l.jp)) continue;
    if (!trainingWindow(row.v, row.l, duration, 0)) continue;
    if (!byVersion.has(row.v.key)) byVersion.set(row.v.key, []);
    byVersion.get(row.v.key)!.push(row);
  }
  const ordered = [...byVersion.values()].flatMap((batch) =>
    batch.sort((a, b) => a.l.a - b.l.a),
  );
  const visible = level === "指定片段" ? ordered.slice(from, to + 1) : ordered;
  const selected = visible.filter(({ l }) => !excluded.has(l));
  return (
    <Modal
      title="难句专项练习"
      icon={ListChecks}
      className="trainingSetup"
      close={close}
      dismissOutside
    >
      <div className="trainingStyles" role="group" aria-label="训练方式">
        {Object.entries(trainingStyles).map(([id, name]) => (
          <button
            key={id}
            aria-pressed={style === id}
            onClick={() => setStyle(id as TrainingStyle)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="styleHelp">
        {
          {
            classic: "按设定遍数练唱，唱完后自评进入下一句。",
            echo: "听完一句，原声暂停。按当前倍速留出同样长的时间给你唱。",
            fade: "每句五遍，从完整提示逐步过渡到脱稿。按住 H 可看原文。",
            mask: "隐藏部分词语，保留上下文。按住 H 可看原文。",
            dictation: "听完后写下整句，按 Enter 核对。听写结果与演唱自评分开记录。",
            fill: "听歌补全一个空缺词。按住 H 可查看原文，每句只统计首次核对。",
            blind: "只看起唱倒计时和本句进度。按住 H 可看原文。",
          }[style]
        }
      </p>
      <div className="trainingFilters">
        {!single && (
          <label>
            歌曲
            <select
              aria-label="专项歌曲"
              value={songId}
              onChange={(e) => selectSong(e.target.value)}
            >
              <option value="">全部歌曲</option>
              {[...songs].map(([id, name]) => (
                <option value={id} key={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          选择范围
          <select
            aria-label="专项范围"
            value={level}
            onChange={(e) => selectLevel(e.target.value)}
          >
            <option value="待复习">全部待复习</option>
            <option>还会卡</option>
            <option>能跟唱</option>
            {single && (
              <>
                <option>全部歌词</option>
                <option>指定片段</option>
              </>
            )}
          </select>
        </label>
      </div>
      {level === "指定片段" && ordered.length > 0 && (
        <div className="trainingFilters clipRange">
          <label>
            起始句
            <select
              aria-label="起始句"
              value={from}
              onChange={(e) => {
                setFrom(+e.target.value);
                setTo(Math.max(+e.target.value, to));
              }}
            >
              {ordered.map(({ l }, i) => (
                <option key={l.id} value={i}>
                  {clock(l.a)} · {l.jp}
                </option>
              ))}
            </select>
          </label>
          <label>
            结束句
            <select
              aria-label="结束句"
              value={Math.min(to, ordered.length - 1)}
              onChange={(e) => setTo(+e.target.value)}
            >
              {ordered.map(({ l }, i) => (
                <option key={l.id} disabled={i < from} value={i}>
                  {clock(l.a)} · {l.jp}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="trainingSelection">
        <strong>
          已选 {selected.length} / {visible.length} 句
        </strong>
        <button
          className="link"
          disabled={!visible.length}
          onClick={() => {
            const next = new Set(excluded);
            visible.forEach(({ l }) =>
              selected.length === visible.length ? next.add(l) : next.delete(l),
            );
            exclude(next);
          }}
        >
          {visible.length && selected.length === visible.length
            ? "取消全选"
            : "全选"}
        </button>
      </div>
      <div className="trainingList">
        {!visible.length && <p>当前范围没有可练习的歌词。</p>}
        {visible.map(({ s, v, l }) => (
          <label key={JSON.stringify([v.key, l.id])}>
            <input
              type="checkbox"
              aria-label={"练习 " + l.jp}
              checked={!excluded.has(l)}
              onChange={(e) => {
                const next = new Set(excluded);
                if (e.target.checked) next.delete(l);
                else next.add(l);
                exclude(next);
              }}
            />
            <span>
              <strong lang="ja">{l.jp}</strong>
              <small>
                {!single && s.name + " · "}
                {v.label} · {clock(l.a)}
              </small>
            </span>
            <small>{l.grade || "未评价"}</small>
          </label>
        ))}
      </div>
      {ordered.length < candidates.length && (
        <small>
          已跳过 {candidates.length - ordered.length} 句没有有效起止时间的歌词。
        </small>
      )}
      <div className="trainingSettings">
        <label>
          提前播放
          <select
            aria-label="提前播放"
            value={lead}
            onChange={(e) => setLead(+e.target.value)}
          >
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n} 秒
              </option>
            ))}
          </select>
        </label>
        <label>
          每句重复
          <select
            aria-label="每句重复"
            value={style === "fade" ? 5 : passes}
            disabled={style === "fade"}
            onChange={(e) => setPasses(+e.target.value)}
          >
            {[1, 3, 5].map((n) => (
              <option key={n} value={n}>
                {n} 遍
              </option>
            ))}
          </select>
        </label>
        <label>
          每遍间隔
          <select
            aria-label="每遍间隔"
            disabled={style !== "fade" && passes === 1}
            value={gap}
            onChange={(e) => setGap(+e.target.value)}
          >
            {[0, 1, 2, 3, 5].map((n) => (
              <option key={n} value={n}>
                {n} 秒
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>唱完后自评进入下一句。可在播放栏调整倍速。</small>
      <div className="modalActions">
        <button onClick={close}>取消</button>
        <button
          className="primary"
          disabled={!selected.length}
          onClick={() =>
            start({
              fromJournal: !single,
              items: selected.map(trainingTarget),
              answers: [],
              lead: lead * 1000,
              gap: gap * 1000,
              style,
              passes: style === "fade" ? 5 : passes,
            })
          }
        >
          <Play />
          开始专项
        </button>
      </div>
    </Modal>
  );
}

export function TrainingPanel({
  round,
  guide,
  line,
  pass,
  notice,
  play,
  stop,
  study,
  rate,
  update,
  exit,
}: {
  round: TrainingRound;
  guide?: Guide;
  line?: Line;
  pass: number;
  notice: string;
  play: () => void;
  stop: () => void;
  study: () => void;
  rate: (l: Line) => Promise<boolean>;
  update: (r: TrainingRound) => void;
  exit: () => void;
}) {
  const [saving, setSaving] = useState(false),
    [failed, setFailed] = useState(false);
  const busy = useRef(false);
  const writing = round.style === "dictation" || round.style === "fill";
  const [firstCheck, setFirstCheck] = useState<boolean>();
  const index = round.answers.length;
  const checks = [...(round.checks ?? []), firstCheck ?? null];
  const total = round.items.length;
  const done = index === total || round.finished;
  async function answer(grade: string) {
    if (busy.current) return;
    stop();
    if (grade && line) {
      busy.current = true;
      setSaving(true);
      try {
        if (!(await rate({ ...line, grade, date: Date.now() }))) {
          setFailed(true);
          return;
        }
      } catch {
        setFailed(true);
        return;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    }
    update({ ...round, checks: writing ? checks : undefined, answers: [...round.answers, grade] });
  }
  if (done) {
    const { smooth, improved, retry: singingRetry, rated } = trainingSummary(round);
    const retry = writing ? round.items.flatMap((item,i) =>
      round.checks?.[i] === true ? [] : [{...item, before:round.answers[i] || item.before}]
    ) : singingRetry;
    return (
      <section className="trainingPanel trainingResult">
        <Check />
        <h3>{index === total ? "本轮练习完成" : "本轮已结束"}</h3>
        <p>
          已评 {rated} / {total} 句 · 已唱顺 {smooth} 句 · {writing ? "待核对或订正" : "待练"} {retry.length}{" "}
          句
        </p>
        {writing && <p>{round.checks?.some(x=>x!=null) ? "首次核对正确 "+round.checks.filter(Boolean).length+" / "+round.checks.filter(x=>x!=null).length+" 句" : "本轮尚未核对答案"}</p>}
        {rated > 0 && !writing && (
          <RoundFeedback>
            {retry.length
              ? "下一轮先听一句，再跟唱一句。卡住时可以进入精读拆开听。"
              : smooth === total
                ? "这轮都标记唱顺了，下次试试看着更少的提示唱。"
                : "下次试试把练过的句子连起来唱。"}
          </RoundFeedback>
        )}
        {improved.length > 0 && <strong>进步了 {improved.length} 句</strong>}
        {improved.map((item) => (
          <p
            className="trainingBetter"
            key={JSON.stringify([item.key, item.id])}
          >
            <span lang="ja">{item.jp}</span>
            <small>
              {item.name} · {item.before} → {item.after}
            </small>
          </p>
        ))}
        {retry.length > 0 && (
          <button
            className="primary"
            onClick={() =>
              update({ ...round, answers: [], checks: [], items: retry, finished: false })
            }
          >
            <RotateCcw />
            再练剩余 {retry.length} 句
          </button>
        )}
        <button onClick={exit}>
          {round.daily ? "返回今日练习" : "完成专项"}
        </button>
      </section>
    );
  }
  const before = round.items[index].before;
  return (
    <section className="trainingPanel" aria-label="难句专项练习">
      <div className="trainingSelection">
        <h3>
          <Headphones />
          {round.daily
            ? "今日复唱"
            : guide
              ? trainingStyles[round.style]
              : "难句专项"}
        </h3>
        <strong aria-live="polite">
          {index + 1} / {total}
        </strong>
      </div>
      <progress aria-label="本轮进度" value={index} max={total} />
      <div className="trainingText">
        <small>
          {line && clock(line.a)} · 上次
          {before ? "「" + before + "」" : "未评价"}
        </small>
        {guide && line ? (
          <GuideText guide={guide} />
        ) : (
          <>
            <h2 lang="ja">
              {line ? (
                <Furigana text={line.jp} manual={line.kana} ruby={line.ruby} />
              ) : (
                "原句已变化，请跳过"
              )}
            </h2>
            <p>{line?.zh || line?.analysis?.zh}</p>
          </>
        )}
      </div>
      {writing && line && <ListeningAnswer line={line} fill={round.style==="fill"} onFirst={setFirstCheck}/>}
      <div className="trainingControls">
        <button
          className="primary"
          disabled={saving || !line}
          onClick={pass ? stop : play}
        >
          {pass ? (
            <>
              <Square />
              停止 {pass}/{round.passes}
            </>
          ) : (
            <>
              <Play />
              {writing ? "重听本句" : "练唱本句"}
            </>
          )}
        </button>
        <button disabled={saving || !line} onClick={study}>
          <BookOpen />
          精读本句
        </button>
      </div>
      <small role="status">
        {notice ||
          "提前 " +
            round.lead / 1000 +
            " 秒 · 每句 " +
            round.passes +
            " 遍" +
            (round.passes > 1 ? " · 间隔 " + round.gap / 1000 + " 秒" : "")}
      </small>
      <div className="trainingRate">
        <strong>{saving ? "正在保存…" : "这句唱得怎么样？"}</strong>
        <div>
          {grades.map((grade) => (
            <button
              key={grade}
              disabled={saving || !line}
              onClick={() => answer(grade)}
            >
              {grade}
              <ChevronRight />
            </button>
          ))}
        </div>
        {failed && (
          <p role="alert">本次自评还未保存，请处理上方的保存提示后重试。</p>
        )}
        <div className="trainingSelection">
          <button
            className="link"
            disabled={saving}
            onClick={() => {
              stop();
              update({ ...round, checks: writing ? checks : undefined, finished: true });
            }}
          >
            结束本轮
          </button>
          <button className="link" disabled={saving} onClick={() => answer("")}>
            {writing && firstCheck !== undefined ? "下一题（不自评）" : "跳过本句"}
            <SkipForward />
          </button>
        </div>
      </div>
    </section>
  );
}
