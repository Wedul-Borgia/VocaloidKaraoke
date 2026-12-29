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
  trainingTarget,
  trainingSummary,
  trainingWindow,
  type TrainingRound,
} from "../../domain/training";
import { Furigana } from "../reading/Furigana";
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
        (level === "待复习"
          ? l.grade === grades[0] || l.grade === grades[1]
          : l.grade === level)),
  );
  // Keep each player loaded for its whole batch, even if the journal
  // interleaves ratings from multiple versions.
  const byVersion = new Map<string, LineRef[]>();
  for (const row of candidates) {
    if (!trainingWindow(row.v, row.l, duration, 0)) continue;
    if (!byVersion.has(row.v.key)) byVersion.set(row.v.key, []);
    byVersion.get(row.v.key)!.push(row);
  }
  const visible = [...byVersion.values()].flatMap((batch) =>
    batch.sort((a, b) => a.l.a - b.l.a),
  );
  const selected = visible.filter(({ l }) => !excluded.has(l));
  return (
    <Modal
      title="难句专项练习"
      icon={ListChecks}
      className="trainingSetup"
      close={close}
      dismissOutside
    >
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
            {single && <option>全部歌词</option>}
          </select>
        </label>
      </div>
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
      {visible.length < candidates.length && (
        <small>
          已跳过 {candidates.length - visible.length} 句没有有效起止时间的歌词。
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
            value={passes}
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
            disabled={passes === 1}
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
              passes,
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
  const index = round.answers.length;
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
    update({ ...round, answers: [...round.answers, grade] });
  }
  if (done) {
    const { smooth, improved, retry, rated } = trainingSummary(round);
    return (
      <section className="trainingPanel trainingResult">
        <Check />
        <h3>{index === total ? "本轮练习完成" : "本轮已结束"}</h3>
        <p>
          已评 {rated} / {total} 句 · 已唱顺 {smooth} 句 · 待练 {retry.length}{" "}
          句
        </p>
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
              update({ ...round, answers: [], items: retry, finished: false })
            }
          >
            <RotateCcw />
            再练剩余 {retry.length} 句
          </button>
        )}
        <button onClick={exit}>完成专项</button>
      </section>
    );
  }
  const before = round.items[index].before;
  return (
    <section className="trainingPanel" aria-label="难句专项练习">
      <div className="trainingSelection">
        <h3>
          <Headphones />
          难句专项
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
        <h2 lang="ja">
          {line ? (
            <Furigana text={line.jp} manual={line.kana} ruby={line.ruby} />
          ) : (
            "原句已变化，请跳过"
          )}
        </h2>
        <p>{line?.zh || line?.analysis?.zh}</p>
      </div>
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
              练唱本句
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
              update({ ...round, finished: true });
            }}
          >
            结束本轮
          </button>
          <button className="link" disabled={saving} onClick={() => answer("")}>
            跳过本句
            <SkipForward />
          </button>
        </div>
      </div>
    </section>
  );
}
