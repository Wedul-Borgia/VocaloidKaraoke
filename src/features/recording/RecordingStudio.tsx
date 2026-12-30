import RecordingArchive from "./RecordingArchive";
import { takeInfo } from "../../domain/archive";
import { Calibration } from "./Calibration";
import { MicCheck } from "./MicCheck";
import { shiftLabel } from "../../domain/calibration";
import "./calibration.css";
import { LivePitch } from "./LivePitchChart";
import { PitchPanel } from "./PitchPanel";
import { useRef, useState, useEffect, useMemo } from "react";
import {
  FolderOpen,
  Mic2,
  SlidersHorizontal,
  AudioLines,
  Square,
  Download,
  Save,
  Trash2,
  Music2,
  RotateCcw,
  Flag,
  X,
} from "lucide-react";
import { Modal } from "../../components/Modal";
import { useConfirm } from "@/components/ui/confirm";
import { clock, type Line, type Version } from "../../domain/model";
import {
  recordRange,
  voiceWav,
  type Take,
  type Mark,
} from "../../domain/recording";
import { recordings, saveTake, removeTake } from "../../browser/takes";
import type { Control } from "../player/player";
import { Furigana } from "../reading/Furigana";
import { Track } from "./Track";
import { useComparison } from "./useComparison";
import "./studio.css";

async function decode(blob: Blob) {
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(
    await blob.arrayBuffer(),
  );
}
function stamp(t: Take) {
  return (
    new Date(t.created).toLocaleString("zh-CN", { hour12: false }) +
    " · " +
    (t.title || t.label) +
    " · " +
    clock(t.range.a)
  );
}
export default function RecordingStudio({
  v,
  song,
  focus,
  controller,
  close,
}: {
  v: Version;
  song: string;
  focus?: Line;
  controller: { current: Control | null };
  close: () => void;
}) {
  const ask = useConfirm();
  const [takes, setTakes] = useState<Take[]>([]);
  const [take, setTake] = useState<Take>();
  const [archive, setArchive] = useState(false);
  const [tool, setTool] = useState<"mic" | "calibration">();
  const shift = take?.shiftMs ?? 0;
  const audio = useComparison(controller, take);
  const calibrationDirty =
    !!take && (takes.find((t) => t.id === take.id)?.shiftMs ?? 0) !== shift;
  const { position, active, reference, voice, busy, recording, report, seek } =
    audio;
  const original = useRef(controller.current?.read() ?? 0);
  const file = useRef<HTMLInputElement>(null);
  const lines = useMemo(() => v.lines.filter((l) => l.jp.trim()), [v.lines]);
  const initial = Math.max(
    0,
    lines.findIndex((l) => l.id === focus?.id),
  );
  const [scope, setScope] = useState(lines.length ? "单句" : "整曲");
  const [first, setFirst] = useState(initial),
    [last, setLast] = useState(initial);
  const [live, setLive] = useState(true);
  const [follow, setFollow] = useState(true);

  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const demoAudio = useRef<AudioBuffer | undefined>(undefined);
  const [fileName, setFile] = useState("");
  const stored = takes.some((t) => t.id === take?.id);
  const locked = busy || loading;
  const duration = reference
    ? Math.round(reference.duration * 1000)
    : controller.current?.duration() || 0;
  const range =
    take?.range ??
    (scope === "整曲"
      ? recordRange(v, duration)
      : recordRange(
          v,
          duration,
          lines[first],
          lines[scope === "单句" ? first : last],
        ));
  const length = range ? range.b - range.a : 0;
  const time = (range?.a ?? 0) + position + (v.lyricLeadMs ?? 0);
  const line = lines.findLast((l) => l.a <= time && (!l.b || time < l.b));
  const counting = recording && recording.elapsed < 0;
  useEffect(() => {
    let alive = true;
    const local = controller.current?.videoSource();
    const demo =
      local?.kind === "demo" && local.demoUrl?.startsWith("blob:")
        ? local.demoUrl
        : null;
    Promise.allSettled([
      recordings(v.key),
      demo
        ? fetch(demo)
            .then((r) => r.blob())
            .then(decode)
        : Promise.resolve(undefined),
    ]).then(([saved, ref]) => {
      if (!alive) return;
      if (saved.status === "fulfilled") setTakes(saved.value);
      else report("无法读取本机录音，录制后仍可导出 WAV。");
      if (ref.status === "fulfilled") {
        demoAudio.current = ref.value;
        audio.setReference(ref.value);
      }
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy]);
  async function discard() {
    audio.pause();
    return (
      !dirty ||
      (await ask(
        "放弃未保存的更改？",
        "放弃更改",
        stored
          ? "本次标记或校准尚未保存。"
          : "这次录音还未保存，放弃后无法恢复。",
      ))
    );
  }
  async function leave() {
    if (busy) {
      audio.stop();
      return;
    }
    if (!(await discard())) return;
    controller.current?.jump(original.current, false);
    close();
  }
  async function reset() {
    if (!(await discard())) return;
    setDirty(false);
    setTake(undefined);
    audio.setVoice(undefined);
    seek(0);
    report("");
  }
  async function load(t: Take) {
    if (!(await discard())) return;
    setLoading(true);
    try {
      const buffer = await decode(t.audio);
      const same = range?.a === t.range.a && range?.b === t.range.b;
      seek(same ? position : 0);
      audio.setVoice(buffer);
      setTake(t);
      setDirty(false);
      report("");
    } catch {
      report("无法读取这份录音。");
    } finally {
      setLoading(false);
    }
  }
  async function start() {
    if (!range || locked) return;
    if (!(await discard())) return;
    const buffer = await audio.record(range, follow, live);
    if (!buffer) return;
    setTake(
      takeInfo(
        {
          id: crypto.randomUUID(),
          version: v.key,
          created: Date.now(),
          label: take?.label ?? scope,
          range,
          audio: voiceWav(buffer.getChannelData(0), buffer.sampleRate),
          marks: [],
        },
        song,
        v,
      ),
    );
    setDirty(true);
  }
  async function persist() {
    if (!take) return;
    setLoading(true);
    try {
      await saveTake(take);
      setTakes((old) =>
        [take, ...old.filter((t) => t.id !== take.id)].sort(
          (a, b) => b.created - a.created,
        ),
      );
      setDirty(false);
      report("");
    } catch {
      report("本机保存失败，请先导出 WAV 并检查浏览器存储空间。");
    } finally {
      setLoading(false);
    }
  }
  async function erase() {
    if (!take) return;
    audio.pause();
    if (
      !(await ask(
        "删除这份录音？",
        "确认删除",
        "将从本机删除录音和标记，此操作无法撤销。",
      ))
    )
      return;
    setLoading(true);
    try {
      await removeTake(take.id);
      setTakes((old) => old.filter((t) => t.id !== take.id));
      setTake(undefined);
      setDirty(false);
      audio.setVoice(undefined);
      seek(0);
      report("");
    } catch {
      report("删除失败，请重试。");
    } finally {
      setLoading(false);
    }
  }
  async function attach(f: File) {
    audio.pause();
    setLoading(true);
    try {
      const buffer = await decode(f);
      audio.setReference(buffer);
      setFile(f.name);
      seek(0);
      report("");
    } catch {
      report("无法解码，请使用浏览器支持的音频文件。");
    } finally {
      setLoading(false);
    }
  }
  function download() {
    if (!take) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(take.audio);
    a.download = song + "-" + take.label + "-" + take.created + ".wav";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function mark(marks: Mark[]) {
    if (!take) return;
    setTake({ ...take, marks });
    setDirty(true);
  }
  function listen(side: "source" | "voice") {
    if (!range) return;
    if (active === side) audio.pause();
    else void audio.play(side, range);
  }
  const entries = useMemo(
    () =>
      lines.map((l, i) => (
        <option key={l.id} value={i}>
          {clock(l.a)} · {l.jp}
        </option>
      )),
    [lines],
  );
  return (
    <Modal
      title="录音与原唱对照"
      icon={Mic2}
      close={leave}
      className="recordStudio"
    >
      <div className="studioSelect">
        <select
          aria-label="录音范围"
          disabled={locked || !!take}
          value={take?.label ?? scope}
          onChange={(e) => {
            seek(0);
            setScope(e.target.value);
          }}
        >
          {["单句", "片段", "整曲"].map((x) => (
            <option key={x} disabled={!lines.length && x !== "整曲"}>
              {x}
            </option>
          ))}
        </select>
        {!take && scope !== "整曲" && (
          <select
            aria-label="录音起始句"
            disabled={locked}
            value={first}
            onChange={(e) => {
              seek(0);
              setFirst(+e.target.value);
              setLast(Math.max(last, +e.target.value));
            }}
          >
            {entries}
          </select>
        )}
        {!take && scope === "片段" && (
          <select
            aria-label="录音结束句"
            disabled={locked}
            value={last}
            onChange={(e) => {
              seek(0);
              setLast(+e.target.value);
            }}
          >
            {entries.slice(first)}
          </select>
        )}
        {take && (
          <button disabled={locked} onClick={reset}>
            换范围
          </button>
        )}
        <select
          aria-label="历史录音"
          value={stored ? take?.id : ""}
          disabled={locked || !takes.length}
          onChange={(e) => {
            const old = takes.find((t) => t.id === e.target.value);
            if (old) void load(old);
            else void reset();
          }}
        >
          <option value="">
            {take && !stored ? "本次录音" : "历史录音 · " + takes.length}
          </option>
          {takes.map((t) => (
            <option key={t.id} value={t.id}>
              {stamp(t)}
            </option>
          ))}
        </select>
      </div>
      <div className="studioCue">
        <small>
          {range
            ? clock(range.a) + " – " + clock(range.b)
            : "请先加载视频或选择有效范围"}{" "}
          · {v.label}
        </small>
        <div lang="ja">
          {line ? (
            <Furigana text={line.jp} manual={line.kana} ruby={line.ruby} />
          ) : (
            "♪"
          )}
        </div>
        <small>{line?.zh || line?.analysis?.zh}</small>
      </div>
      <div className="studioBar">
        <strong>
          {clock(position, true)}
          {Math.floor(position) % 1000 === 0 ? ".000" : ""}{" "}
          <span>/ {clock(length, true)}</span>
        </strong>
        <div className="studioStatus" role="status">
          {busy
            ? recording === null
              ? "等待麦克风权限…"
              : recording?.waiting
                ? "正在同步播放器…"
                : counting
                  ? Math.ceil(-recording!.elapsed / 1000) + " 秒后开唱"
                  : "正在录音"
            : loading
              ? "正在读取…"
              : dirty
                ? "尚未保存"
                : take
                  ? "已保存到本机"
                  : "点击音轨切换试听"}
        </div>
        {!busy && (
          <button className="link" onClick={() => seek(0)} disabled={locked}>
            <RotateCcw />
            回到开头
          </button>
        )}
        {busy && (
          <meter
            aria-label="麦克风音量"
            min="0"
            max="1"
            value={recording?.level ?? 0}
          />
        )}
      </div>
      {busy && live ? (
        <LivePitch hz={recording?.pitch} />
      ) : (
        <div className="takeTracks">
          <Track
            label="原唱"
            start={range?.a ?? 0}
            length={length || 1}
            buffer={reference}
            active={active === "source"}
            disabled={locked || !range}
            play={() => listen("source")}
            seek={seek}
            position={position}
            empty="播放器回听 · 选择本地音频可显示波形"
          />
          <Track
            label="录音"
            start={0}
            length={length || 1}
            buffer={busy ? undefined : voice}
            active={active === "voice"}
            disabled={locked || !take}
            play={() => listen("voice")}
            seek={seek}
            position={position}
            marks={
              busy
                ? []
                : take?.marks
                    .map((m) => ({ ...m, at: m.at + shift }))
                    .filter((m) => m.at >= 0 && m.at < length)
            }
            empty={busy ? "录制结束后显示波形" : "录制或选择一份历史录音"}
          />
        </div>
      )}
      <div className="studioTools">
        <input
          hidden
          type="file"
          accept="audio/*"
          ref={file}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void attach(f);
          }}
        />
        <button
          disabled={locked}
          className="link"
          title={fileName || "选择与视频时间一致的整首音频，仅本次使用"}
          onClick={() => file.current?.click()}
        >
          <Music2 />
          {fileName ? "更换本地原唱" : "选择本地原唱"}
        </button>
        {fileName && (
          <>
            <small className="refName" title={fileName}>
              {fileName}
            </small>
            <button
              aria-label="移除本地原唱"
              className="link"
              disabled={locked}
              onClick={() => {
                seek(0);
                audio.setReference(demoAudio.current);
                setFile("");
                report("");
              }}
            >
              <X />
            </button>
          </>
        )}
        <label>
          <input
            type="checkbox"
            checked={follow}
            disabled={locked}
            onChange={(e) => setFollow(e.target.checked)}
          />
          跟随原唱录制
        </label>
        <label>
          <input
            type="checkbox"
            checked={live}
            disabled={locked}
            onChange={(e) => setLive(e.target.checked)}
          />
          实时音高
        </label>
      </div>
      {!busy && (
        <div className="studioDiagnostics">
          <button
            disabled={locked}
            onClick={() => {
              audio.pause();
              setArchive(true);
            }}
          >
            <FolderOpen />
            录音档案
          </button>
          <button
            disabled={locked}
            onClick={() => {
              audio.pause();
              setTool("mic");
            }}
          >
            <AudioLines />
            麦克风检测
          </button>
          {take && audio.rawVoice && (
            <button
              className={shift ? "hasShift" : ""}
              disabled={locked}
              onClick={() => {
                audio.pause();
                setTool("calibration");
              }}
            >
              <SlidersHorizontal />
              录音校准{shift ? " · " + shiftLabel(shift) : ""}
            </button>
          )}
        </div>
      )}
      {archive && (
        <RecordingArchive
          close={() => setArchive(false)}
          scope={{
            song,
            v,
            active: take?.id,
            dirty,
            sync: (rows) => {
              setTakes(rows);
              if (stored && take) {
                const next = rows.find((t) => t.id === take.id);
                if (next)
                  setTake(
                    dirty
                      ? { ...next, marks: take.marks, shiftMs: take.shiftMs }
                      : next,
                  );
                else if (!dirty) {
                  audio.setVoice(undefined);
                  setTake(undefined);
                  seek(0);
                }
              }
            },
            load: (t) => {
              setArchive(false);
              void load(t);
            },
          }}
        />
      )}
      {tool === "mic" && <MicCheck close={() => setTool(undefined)} />}
      {tool === "calibration" && take && audio.rawVoice && (
        <Calibration
          raw={audio.rawVoice}
          reference={reference}
          songStart={take.range.a}
          duration={length}
          initial={shift}
          position={position}
          close={() => setTool(undefined)}
          apply={(ms) => {
            if (ms !== shift) {
              setTake({ ...take, shiftMs: ms });
              setDirty(true);
              report("");
            }
            setTool(undefined);
          }}
        />
      )}
      {take && voice && !busy && (
        <PitchPanel
          key={take.id}
          loading={loading}
          take={take}
          takes={takes}
          voice={voice}
          local={fileName ? reference : undefined}
          position={position}
          playing={active === "voice"}
          seek={seek}
          decode={decode}
          live={live}
          lyricAt={(at) => {
            const ms = at + (v.lyricLeadMs ?? 0);
            return (
              lines.findLast((l) => l.a <= ms && (!l.b || ms < l.b))?.jp ?? ""
            );
          }}
          saveRetry={async (clip) => {
            clip = takeInfo(clip, song, v);
            await saveTake(clip);
            setTakes((old) => [clip, ...old]);
          }}
          pause={audio.pause}
          replay={(from, to) => void audio.play("voice", take.range, from, to)}
        />
      )}
      {take && !busy && (
        <div className="takeNotes">
          <span>标记当前位置</span>
          {(["节奏", "发音"] as const).map((kind) => (
            <button
              key={kind}
              disabled={
                locked ||
                position < shift ||
                position >= (voice?.duration ?? 0) * 1000 ||
                take.marks.some(
                  (m) =>
                    m.kind === kind && m.at === Math.round(position) - shift,
                )
              }
              onClick={() =>
                mark(
                  [
                    ...take.marks,
                    { at: Math.round(position) - shift, kind },
                  ].sort((a, b) => a.at - b.at),
                )
              }
            >
              <Flag />
              {kind}
            </button>
          ))}
          {take.marks.map((m, i) => (
            <div key={i}>
              <button
                onClick={() => seek(m.at + shift)}
                disabled={locked || m.at + shift < 0 || m.at + shift >= length}
              >
                {m.at + shift < 0 || m.at + shift >= length
                  ? "超出范围"
                  : clock(m.at + shift, true)}{" "}
                · {m.kind}
              </button>
              <button
                aria-label={"移除" + m.kind + "标记"}
                disabled={locked}
                onClick={() => mark(take.marks.filter((x) => x !== m))}
              >
                <X />
              </button>
            </div>
          ))}
        </div>
      )}
      {audio.issue && <p role="alert">{audio.issue}</p>}
      <p className="takeHint">
        建议佩戴耳机。倒数 3 秒后录入麦克风，仅在本机保存。原唱文件仅本次使用。
      </p>
      <div className="modalActions">
        {busy ? (
          <button className="recordNow" onClick={audio.stop}>
            <Square />
            {!recording || counting || recording.waiting
              ? "取消录音"
              : "停止录音"}
          </button>
        ) : (
          <>
            <button
              className="recordNow"
              disabled={locked || !range}
              onClick={start}
            >
              <Mic2 />
              {take ? "重新录制" : "开始录音"}
            </button>
            {stored && (
              <button disabled={locked} onClick={erase}>
                <Trash2 />
                删除
              </button>
            )}
            <button disabled={!take || locked} onClick={download}>
              <Download />
              导出 WAV
            </button>
            <button
              className="primary"
              disabled={!dirty || locked}
              onClick={persist}
            >
              <Save />
              {stored
                ? calibrationDirty
                  ? "保存校准"
                  : "保存标记"
                : "保存录音"}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
