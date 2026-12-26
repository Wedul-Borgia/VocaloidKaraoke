import { Check, CircleDashed, RotateCcw, AudioLines } from "lucide-react";
import { clock, grades, type Line } from "../../domain/model";

const marks = [CircleDashed, AudioLines, Check];

export function LineRating({
  line,
  replay,
  rate,
}: {
  line?: Line;
  replay: (line: Line) => void;
  rate: (line: Line) => void;
}) {
  return (
    <section className="lineRating" aria-label="本句自评">
      <div className="ratingTarget">
        <div>
          <small>
            本句自评
            {line && (
              <time>
                {clock(line.a)}
                {line.b ? " – " + clock(line.b) : ""}
              </time>
            )}
          </small>
          <strong lang="ja" title={line?.jp || line?.note}>
            {line ? line.jp || line.note || "时间点" : "请选择要练习的歌词"}
          </strong>
        </div>
        <button disabled={!line} onClick={() => line && replay(line)}>
          <RotateCcw />
          重唱本句
        </button>
      </div>
      <div className="ratingChoices">
        {grades.map((grade, i) => {
          const active = line?.grade === grade;
          const Mark = marks[i];
          return (
            <button
              key={grade}
              disabled={!line}
              aria-pressed={active}
              title={active ? "再次点击取消自评" : undefined}
              onClick={() =>
                line &&
                rate({ ...line, grade: active ? "" : grade, date: Date.now() })
              }
            >
              <Mark />
              {grade}
            </button>
          );
        })}
      </div>
    </section>
  );
}
