import {
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Play,
  Check,
  ChevronDown,
} from "lucide-react";
import { Modal } from "../components/Modal";
import { grades, clock } from "../domain/model";
import { localDay } from "../domain/daily";
import {
  formatDuration,
  percent,
  songProgress,
  practiceWeek,
} from "../domain/progress";
import type { Song, Version } from "../domain/types";
import type { Enter } from "./SongList";
import "./progress.css";

const labels = ["未自评", ...grades];
function date(day: number) {
  const d = new Date(day * 86400000);
  return d.getUTCMonth() + 1 + "/" + d.getUTCDate();
}
type Props = {
  s: Song;
  v: Version;
  select: (key: string) => void;
  close: () => void;
  enter: Enter;
  change: (s: Song) => Promise<boolean>;
};

function Weekly({
  v,
  stats,
}: {
  v: Version;
  stats: ReturnType<typeof songProgress>;
}) {
  const [offset, setOffset] = useState(0);
  const [selected, select] = useState<number>();
  const today = localDay(Date.now());
  const week = practiceWeek(v, stats.history, today, offset);
  const previous = practiceWeek(v, stats.history, today, offset + 1, today - 7);
  const priorLabel = offset === 0 ? "上周同期" : "前一周";
  const max = Math.max(1, ...week.days.map((d) => d.ms));
  const highlighted = week.days.find((d) => d.day === selected);
  const delta = week.total - previous.total;
  const earliest = useMemo(() => {
    let min = today;
    for (const day of Object.keys(v.practiceMs ?? {}))
      min = Math.min(min, Number(day));
    for (const e of stats.history)
      if (e.date) min = Math.min(min, localDay(e.date));
    return min;
  }, [stats, v, today]);
  function move(n: number) {
    setOffset(n);
    select(undefined);
  }
  return (
    <section className="learnWeek" aria-label="每周练习">
      <div className="learnRow">
        <strong>
          {offset === 0 ? "本周练唱" : offset === 1 ? "上周练唱" : "每周练唱"}
        </strong>
        <div className="learnStepper">
          <button
            aria-label="前一周"
            disabled={week.start <= earliest}
            onClick={() => move(offset + 1)}
          >
            <ChevronLeft />
          </button>
          {date(week.start)} – {date(week.start + 6)}
          <button
            aria-label="后一周"
            disabled={!offset}
            onClick={() => move(offset - 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="learnTime">
        {week.total ? formatDuration(week.total) : "暂无计时"}{" "}
        <small>
          {previous.total && week.total
            ? "较" +
              priorLabel +
              " " +
              (delta > 0 ? "+" : delta < 0 ? "−" : "") +
              formatDuration(Math.abs(delta))
            : week.total
              ? priorLabel + "暂无计时"
              : "从 v1.29 起记录"}
        </small>
      </div>
      <div className="learnChart">
        {week.days.map((d, i) => (
          <button
            key={d.day}
            disabled={d.day > today}
            aria-pressed={selected === d.day}
            aria-label={
              date(d.day) +
              " · " +
              formatDuration(d.ms) +
              " · 自评 " +
              d.rated +
              " 次"
            }
            onClick={() => select(d.day === selected ? undefined : d.day)}
          >
            <span>
              <i
                style={{
                  height: d.ms ? Math.max(6, (100 * d.ms) / max) + "%" : "2px",
                }}
                data-filled={!!d.ms}
              />
            </span>
            {"一二三四五六日"[i]}
          </button>
        ))}
      </div>
      <small aria-live="polite">
        {highlighted
          ? date(highlighted.day) +
            " · " +
            formatDuration(highlighted.ms) +
            " · 自评 " +
            highlighted.rated +
            " 次 · 已唱顺 " +
            highlighted.smooth +
            " 次"
          : "自评 " +
            week.ratings +
            " 次 · 已唱顺 " +
            week.smooth +
            " 次 · " +
            priorLabel +
            " " +
            previous.smooth +
            "/" +
            previous.ratings +
            " 次"}
      </small>
    </section>
  );
}
function Report({
  s,
  v,
  stats,
  change,
  enter,
}: {
  s: Song;
  v: Version;
  stats: ReturnType<typeof songProgress>;
  change: Props["change"];
  enter: Enter;
}) {
  const [index, pick] = useState(() => stats.difficult[0]?.index ?? 0);
  const [view, setView] = useState("逐句热力图");
  const [saving, setSaving] = useState(false),
    [failed, setFailed] = useState(false);
  const { rows, total, difficult, counts, history } = stats;
  const map = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = map.current;
    const tile = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !tile) return;
    const { top, bottom } = tile.getBoundingClientRect();
    const bounds = box.getBoundingClientRect();
    if (top < bounds.top || bottom > bounds.bottom)
      box.scrollTop +=
        top - bounds.top - box.clientHeight / 2 + tile.clientHeight / 2;
  }, [index, view]);
  const selected = rows[index],
    l = selected.line;
  function jump(i: number) {
    pick(i);
    setView("逐句热力图");
  }
  async function toggle(key: "understood" | "memorized") {
    if (saving) return;
    setSaving(true);
    try {
      const lines = v.lines.map((x) =>
        x === l ? { ...x, [key]: !x[key] } : x,
      );
      const ok = await change({
        ...s,
        versions: s.versions.map((item) =>
          item === v ? { ...v, lines } : item,
        ),
      });
      setFailed(!ok);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <div className="learnTabs">
        {["逐句热力图", "易卡歌词", "自评历史"].map((name) => (
          <button
            key={name}
            aria-pressed={view === name}
            onClick={() => setView(name)}
          >
            {name}
          </button>
        ))}
      </div>
      {view === "逐句热力图" ? (
        <>
          <div className="learnLegend">
            {[3, 2, 1, 0].map((n) => (
              <span key={n} data-level={n}>
                {labels[n]} {counts[n]}
              </span>
            ))}
          </div>
          <div
            ref={map}
            className="learnMap"
            role="group"
            aria-label="逐句熟练度"
          >
            {rows.map(({ line, level, index: i }) => (
              <button
                key={line.id}
                data-level={level}
                aria-pressed={index === i}
                title={line.jp + " · " + labels[level]}
                aria-label={
                  "第 " + (i + 1) + " 句 · " + labels[level] + " · " + line.jp
                }
                onClick={() => pick(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <section className="learnFocus">
            <div className="learnRow">
              <small>
                第 {index + 1} / {total} 句 · {clock(l.a)} ·{" "}
                {labels[selected.level]}
                {selected.misses > 0 && " · 卡顿 " + selected.misses + " 次"}
              </small>
              <div className="learnStepper">
                <button
                  disabled={!index}
                  aria-label="前一句"
                  onClick={() => pick(index - 1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="后一句"
                  disabled={index + 1 === total}
                  onClick={() => pick(index + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <strong lang="ja">{l.jp}</strong>
            {(l.zh || l.analysis?.zh) && <p>{l.zh || l.analysis?.zh}</p>}
            <div className="learnActions">
              {(["understood", "memorized"] as const).map((key) => (
                <button
                  key={key}
                  disabled={saving}
                  aria-pressed={!!l[key]}
                  onClick={() => toggle(key)}
                >
                  <Check />
                  {key === "understood" ? "已理解" : "能脱稿"}
                </button>
              ))}
              <button onClick={() => enter(v, l, true)} disabled={saving}>
                <BookOpen />
                精读本句
              </button>
              <button
                className="primary"
                onClick={() => enter(v, l)}
                disabled={saving}
              >
                <Play />
                练唱本句
              </button>
            </div>
            {failed && (
              <p role="alert">标记保存失败，请关闭窗口后检查曲库保存提示。</p>
            )}
          </section>
        </>
      ) : view === "易卡歌词" ? (
        <div className="learnHistory">
          {difficult.length === 0 && <p>暂无「还会卡」记录。</p>}
          {difficult.map((row) => (
            <button key={row.line.id} onClick={() => jump(row.index)}>
              <span>{clock(row.line.a)}</span>
              <strong lang="ja">{row.line.jp}</strong>
              <small>
                卡顿 {row.misses} 次 · {labels[row.level]}
              </small>
              <ChevronRight />
            </button>
          ))}
        </div>
      ) : (
        <div className="learnHistory">
          {!history.length && <p>练唱后给歌词自评，就能在这里查看变化。</p>}
          {history.map((e, i) => (
            <button
              key={i}
              onClick={() =>
                jump(rows.findIndex((row) => row.line.id === e.line))
              }
            >
              <span>{new Date(e.date).toLocaleDateString("zh-CN")}</span>
              <strong lang="ja">
                {e.note || rows.find((row) => row.line.id === e.line)?.line.jp}
              </strong>
              <small>{e.title}</small>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export default function ProgressView({
  s,
  v,
  select,
  close,
  enter,
  change,
}: Props) {
  const stats = useMemo(() => songProgress(s, v), [s, v]);
  const { mastery, total, understood, following, memorized, known, words } =
    stats;
  return (
    <Modal
      title="学习进度"
      className="songInsights"
      close={close}
      dismissOutside
      icon={BarChart3}
    >
      <div className="learnRow learnTitle">
        <h3 lang="ja">{s.name}</h3>
        <select
          aria-label="分析版本"
          value={v.key}
          onChange={(e) => select(e.target.value)}
        >
          {s.versions.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </select>
      </div>
      <div className="learnOverview">
        <section className="learnSummary">
          <div className="learnRow">
            <strong>歌曲掌握度</strong>
            <small>
              生词已掌握 {known} / {words}
            </small>
          </div>
          <div className="learnMeters">
            <div
              className="learnRing"
              style={{ "--angle": mastery * 3.6 + "deg" } as CSSProperties}
            >
              <strong>{total ? mastery + "%" : "—"}</strong>
            </div>
            <div>
              {(
                [
                  ["歌词理解", understood],
                  ["跟唱熟练", following],
                  ["脱稿演唱", memorized],
                ] as const
              ).map(([name, count]) => (
                <div className="learnMetric" key={name}>
                  <span>{name}</span>
                  <small>
                    {count} / {total} 句
                  </small>
                  <i>
                    <b style={{ width: percent(count, total) + "%" }} />
                  </i>
                </div>
              ))}
            </div>
          </div>
        </section>
        <Weekly key={v.key} v={v} stats={stats} />
      </div>
      <details className="learnNotes">
        <summary>
          统计说明 <ChevronDown />
        </summary>
        <p>
          掌握度是当前版本三项完成比例的平均值。点选歌词手动确认「已理解」和「能脱稿」，跟唱统计「能跟唱」及「已唱顺」。生词按原形和词性合并，所有收藏出处都掌握才计入。
        </p>
        <p>
          练唱时间从 v1.29
          起按前台练歌播放时长累计，含专项跟唱留白。暂停、后台、精读、编辑与录音对照不计时。每周从周一开始。自评按次数统计，取消自评会清除该句记录。
        </p>
      </details>
      {total ? (
        <Report key={v.key} {...{ s, v, stats, change, enter }} />
      ) : (
        <p>当前版本还没有歌词。导入歌词并进行自评后即可查看逐句进度。</p>
      )}
    </Modal>
  );
}
