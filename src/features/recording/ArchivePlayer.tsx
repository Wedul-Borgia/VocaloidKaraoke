import { vocalProfile, pitchStats } from "../../domain/pitch";
import { useEffect, useRef, useState } from "react";
import { ChartNoAxesCombined, AudioLines } from "lucide-react";
import { clock } from "../../domain/model";
import { sameRange, pitchHistory, archiveDay } from "../../domain/archive";
import type { Take } from "../../domain/recording";
import { alignedVoice } from "./alignedVoice";
import { analyzePitch } from "./analyzePitch";
import { Track } from "./Track";
import { useComparison } from "./useComparison";

export function stampTake(t: Take) {
  return (
    archiveDay(t.created) +
    " " +
    new Date(t.created).toLocaleTimeString("zh-CN", { hour12: false }) +
    " · " +
    (t.title || t.label) +
    (t.best ? " · 最佳" : "")
  );
}
async function decode(file: Blob) {
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(
    await file.arrayBuffer(),
  );
}
async function getVoice(t: Take) {
  return alignedVoice(
    await decode(t.audio),
    t.shiftMs ?? 0,
    t.range.b - t.range.a,
  );
}
function useBuffer(t?: Take) {
  const [state, set] = useState<{
    id: string;
    buffer?: AudioBuffer;
    error?: boolean;
  }>();
  useEffect(() => {
    if (!t) {
      set(undefined);
      return;
    }
    let current = true;
    getVoice(t).then(
      (buffer) => {
        if (current) set({ id: t.id, buffer });
      },
      () => {
        if (current) set({ id: t.id, error: true });
      },
    );
    return () => {
      current = false;
    };
  }, [t]);
  return state?.id === t?.id ? state : undefined;
}

export function ArchivePlayer({
  current,
  others,
}: {
  current: Take;
  others: Take[];
}) {
  const audio = useComparison(useRef(null));
  const [pair, choose] = useState("");
  const candidates = others.filter(
    (t) =>
      t.id !== current.id &&
      t.version === current.version &&
      t.range.a < current.range.b &&
      t.range.b > current.range.a,
  );
  const b = candidates.find((t) => t.id === pair);
  const aState = useBuffer(current),
    bState = useBuffer(b);
  const from = Math.max(current.range.a, b?.range.a ?? 0);
  const to = Math.min(current.range.b, b?.range.b ?? Infinity);
  const length = to - from;
  function row(
    label: string,
    t: Take,
    state: ReturnType<typeof useBuffer>,
    side: "source" | "voice",
  ) {
    const start = from - t.range.a;
    const on = audio.active === side;
    const buffer = state?.buffer;
    return (
      <Track
        label={label}
        start={start}
        length={length}
        buffer={buffer}
        active={on}
        disabled={!buffer}
        play={() => {
          if (on) audio.pause();
          else if (buffer)
            void audio.play(
              side,
              { a: start, b: start + length },
              audio.position,
              undefined,
              { buffer, loop: false },
            );
        }}
        position={Math.min(audio.position, length)}
        seek={audio.seek}
        marks={t.marks
          .map((m) => ({ ...m, at: m.at + (t.shiftMs ?? 0) - start }))
          .filter((m) => m.at >= 0 && m.at < length)}
        empty={state?.error ? "无法读取录音" : "正在读取…"}
      />
    );
  }
  return (
    <div className="archivePlayer">
      <div className="archiveCaption">
        <strong>
          <AudioLines />
          对照回听
        </strong>
        <small>
          {clock(from + audio.position, true)} / {clock(to, true)}
        </small>
      </div>
      {candidates.length > 0 && (
        <label>
          B 轨
          <select
            aria-label="选择 B 轨"
            value={b?.id ?? ""}
            onChange={(e) => {
              audio.seek(0);
              choose(e.target.value);
            }}
          >
            <option value="">选择时间重叠的历史录音</option>
            {candidates.map((t) => (
              <option key={t.id} value={t.id}>
                {stampTake(t)} · {clock(t.range.a)}–{clock(t.range.b)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="takeTracks">
        {row("A 轨", current, aState, "source")}
        {b && row("B 轨", b, bState, "voice")}
      </div>
      <small>
        {b
          ? "切换音轨保留播放位置，仅回听两份录音的重叠部分。"
          : "A 轨为当前录音。可选同版本、时间重叠的录音进行对照。"}
      </small>
      {audio.issue && <p role="alert">{audio.issue}</p>}
    </div>
  );
}

export function Growth({ current, all }: { current: Take; all: Take[] }) {
  const [source, select] = useState("");
  const [file, setFile] = useState<File>();
  const [progress, setProgress] = useState("");
  const [error, report] = useState("");
  const standalone = source === "range-only";
  const [ranges, setRanges] = useState<{id:string; profile:ReturnType<typeof vocalProfile>; steady:number}[]>();
  const [out, setOut] = useState<{
    ids: string[];
    overlap: number;
    errors: number[];
  }>();
  const session = useRef<AbortController | null>(null);
  const group = all.filter((t) => sameRange(t, current));
  const history = group
    .filter((t) => t.id !== source)
    .slice(0, 8)
    .reverse();
  const ref = group.find((t) => t.id === source);
  function clear() {
    session.current?.abort();
    setOut(undefined);
    setRanges(undefined);
    setProgress("");
    report("");
  }
  useEffect(() => () => session.current?.abort(), []);
  async function analyze() {
    clear();
    const job = new AbortController();
    session.current = job;
    const { signal } = job;
    const { a, b } = current.range;
    try {
      setProgress("正在读取参考人声…");
      const guide = standalone ? undefined : ref ? await getVoice(ref) : await decode(file!);
      signal.throwIfAborted();
      const offset = ref ? 0 : a;
      if (guide && !ref && guide.duration * 1000 + 1 < b)
        throw Error("参考音频没有覆盖整段，请选择与视频时间一致的整曲清唱。");
      const baseline = guide && await analyzePitch(guide, offset, b - a, signal);
      const tracks = [];
      for (const t of history) {
        signal.throwIfAborted();
        setProgress(
          "正在本机分析 " + (tracks.length + 1) + " / " + history.length,
        );
        const buffer = await getVoice(t);
        signal.throwIfAborted();
        tracks.push(await analyzePitch(buffer, 0, b - a, signal));
      }
      signal.throwIfAborted();
      if (!baseline) {
        setRanges(tracks.map((track,i) => ({
          id: history[i].id, profile: vocalProfile(track), steady: pitchStats(track).longest,
        })));
        return;
      }
      const result = pitchHistory(tracks, baseline);
      if (result.errors)
        setOut({
          ids: history.map((t) => t.id),
          overlap: result.overlap,
          errors: result.errors,
        });
      else report(result.warning);
    } catch (e) {
      if (!signal.aborted)
        report(
          e instanceof Error && e.message.startsWith("参考音频")
            ? e.message
            : "音频读取或分析失败，请检查格式及录音范围。",
        );
    } finally {
      if (!signal.aborted) setProgress("");
    }
  }
  const chart = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (out) chart.current?.scrollIntoView({ block: "nearest" });
  }, [out]);
  const delta = out ? out.errors[0] - out.errors.at(-1)! : 0;
  return (
    <div className="archiveGrowth">
      <div className="archiveCaption">
        <strong>
          <ChartNoAxesCombined />
          演唱成长
        </strong>
        <small>同段 {group.length} 次</small>
      </div>
      {group.length < 2 ? (
        <small>再保存一份同版本、同起止时间的录音，就能比较变化。</small>
      ) : (
        <>
          <label>
            参考
            <select
              aria-label="成长参考人声"
              value={source}
              onChange={(e) => {
                clear();
                select(e.target.value);
                setFile(undefined);
              }}
            >
              <option value="">本地整曲清唱</option>
              <option value="range-only">无参考 · 音域与平稳段</option>
              {group.length >= 3 &&
                group.map((t) => (
                  <option key={t.id} value={t.id}>
                    {stampTake(t)}
                  </option>
                ))}
            </select>
          </label>
          {!ref && !standalone && (
            <input
              aria-label="选择成长参考音频"
              type="file"
              accept="audio/*"
              onChange={(e) => {
                clear();
                setFile(e.target.files?.[0]);
              }}
            />
          )}
          {standalone ? <small>按时间查看最近 {history.length} 次同段录音。各次独立统计，不评判音准。</small> : <small>
            用同一份参考对照最近 {history.length}{" "}
            次同段录音。只比较每次都清晰的部分。
            {ref
              ? "与历史录音更接近，并不代表唱得更准。"
              : "请选择同调、与视频时间对齐的清唱，仅本次使用。"}
          </small>}
          <button
            className="archiveAnalyze"
            disabled={!standalone && !ref && !file}
            onClick={progress ? clear : analyze}
          >
            {progress ? "取消分析" : out || ranges ? "重新分析" : "分析同段变化"}
          </button>
          {progress && <small role="status">{progress}</small>}
          {error && <small role="alert">{error}</small>}
          {ranges && <section className="rangeHistory" aria-label="同段音域变化">
            <strong>常用音域与最长平稳段</strong>
            {ranges.map(({id,profile,steady}) => {
              const take = group.find(t => t.id === id)!;
              return <div key={id} title={stampTake(take)}>
                <time>{archiveDay(take.created).slice(5)} {new Date(take.created).toLocaleTimeString("zh-CN",{hour12:false})}</time>
                {profile ? <>
                  <span>{profile.low.label}–{profile.high.label}</span>
                  <b>{(steady/1000).toFixed(2)} 秒</b>
                </> : <small>清晰人声不足 0.4 秒</small>}
              </div>;
            })}
            <small>音域取高可信帧的中间 90%。平稳段指连续可辨音高跨度不超过 70 音分的最长时段。唱法和停顿也会影响结果。</small>
          </section>}
          {out && (
            <div className="archiveChart" ref={chart}>
              <strong>
                {delta === 0
                  ? "与首次持平"
                  : (delta > 0 ? "偏差减少 " : "偏差增加 ") +
                    Math.abs(delta) +
                    " 音分"}
              </strong>
              <small>
                首末对比 · 共同可比 {(out.overlap / 1000).toFixed(2)} 秒
              </small>
              {out.ids.map((id, i) => {
                const t = group.find((t) => t.id === id)!;
                return (
                  <div key={id} title={stampTake(t)}>
                    <span>
                      {archiveDay(t.created).slice(5)}{" "}
                      {new Date(t.created).toLocaleTimeString("zh-CN", {
                        hour12: false,
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <i>
                      <b
                        style={{
                          width:
                            (100 * out.errors[i]) / Math.max(1, ...out.errors) +
                            "%",
                        }}
                      />
                    </i>
                    <span>{out.errors[i]} 音分</span>
                  </div>
                );
              })}
              <small>
                与参考的平均绝对偏差，越短越接近。仅供对照，不计入自评。
              </small>
            </div>
          )}
        </>
      )}
    </div>
  );
}
