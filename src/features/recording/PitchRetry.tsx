import { useEffect, useMemo, useRef, useState } from "react";
import { Mic2, Play, Square, Save, Repeat2 } from "lucide-react";
import { Modal } from "../../components/Modal";
import { useConfirm } from "@/components/ui/confirm";
import { clock } from "../../domain/model";
import type { PitchIssue, PitchTrack } from "../../domain/pitch";
import { retryWindow, slicePitch, retryChange } from "../../domain/pitchRetry";
import { voiceWav, type Take } from "../../domain/recording";
import { useComparison } from "./useComparison";
import { usePitch } from "./usePitch";
import { PitchGraph } from "./PitchGraph";
import { LivePitch } from "./LivePitchChart";

type Props = {
  issue: PitchIssue;
  original: AudioBuffer;
  track: PitchTrack;
  refAudio: AudioBuffer;
  reference: PitchTrack;
  offset: number;
  take: Take;
  live: boolean;
  lyricAt: (at: number) => string;
  save: (take: Take) => Promise<void>;
  decode: (file: Blob) => Promise<AudioBuffer>;
  close: () => void;
};

export function PitchRetry({
  issue,
  original,
  track,
  refAudio,
  reference,
  offset,
  take,
  live,
  lyricAt,
  save,
  decode,
  close,
}: Props) {
  const ask = useConfirm();
  // Separate session so the parent take, marks and playback cursor stay intact.
  const audio = useComparison(useRef(null));
  const { voice, recording, busy, active, position } = audio;
  const { setReference } = audio;
  useEffect(() => {
    setReference(refAudio);
  }, [refAudio, setReference]);
  const [loop, setLoop] = useState(true),
    [follow, setFollow] = useState(true);
  const [saving, setSaving] = useState(false),
    [saved, setSaved] = useState(false);
  const { from, to, target } = useMemo(
    () =>
      retryWindow(
        issue,
        Math.min(
          take.range.b - take.range.a,
          original.duration * 1000,
          refAudio.duration * 1000 - offset,
        ),
      ),
    [issue, take, original, refAudio, offset],
  );
  const length = to - from;
  const refStart = offset + from;
  const before = useMemo(() => slicePitch(track, from, to), [track, from, to]);
  const guide = useMemo(
    () => slicePitch(reference, from, to),
    [reference, from, to],
  );
  const result = usePitch(voice, 0, length, decode);
  const after = result?.track;
  const delta = useMemo(
    () => after && retryChange(target, before, after, guide),
    [target, before, after, guide],
  );
  const waiting = !recording || recording.elapsed < 0;
  const lyric = lyricAt(take.range.a + issue.start);
  const dirty = !!voice && !saved;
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
        "放弃未保存的复练录音？",
        "放弃复练录音",
        "原录音和标记会保留。",
      ))
    );
  }
  async function leave() {
    if (saving) return;
    if (busy) return audio.stop();
    if (await discard()) close();
  }
  async function record() {
    if (!(await discard())) return;
    const recorded = await audio.record(
      { a: refStart, b: refStart + length },
      follow,
      live,
    );
    if (recorded) setSaved(false);
  }
  async function persist() {
    if (!voice || saving || saved) return;
    setSaving(true);
    try {
      await save({
        id: crypto.randomUUID(),
        version: take.version,
        created: Date.now(),
        label: "音准复练",
        range: { a: take.range.a + from, b: take.range.a + to },
        audio: voiceWav(voice.getChannelData(0), voice.sampleRate),
        marks: [],
      });
      setSaved(true);
      audio.report("");
    } catch {
      audio.report("保存失败，请检查浏览器存储空间后重试。");
    } finally {
      setSaving(false);
    }
  }
  function listen(
    side: "source" | "before" | "voice",
    label: string,
    buffer: AudioBuffer | undefined,
    start: number,
  ) {
    const on = active === side;
    return (
      <button
        disabled={!buffer || busy || saving}
        aria-pressed={on}
        onClick={() => {
          if (on) return audio.pause();
          if (buffer)
            void audio.play(
              side,
              { a: start, b: start + length },
              0,
              undefined,
              { buffer, loop },
            );
        }}
      >
        {on ? <Square /> : <Play />}
        {on ? "停止" : ""}
        {label}
      </button>
    );
  }
  return (
    <Modal
      title="音准偏差复练"
      icon={Repeat2}
      className="pitchRetry"
      close={leave}
      closeLabel="关闭复练"
    >
      <div className="retryBody">
        <div className="retryIntro">
          <strong>
            {issue.mean > 0 ? "偏高" : "偏低"} {Math.abs(issue.mean)} 音分
          </strong>
          <small>
            录音 {clock(issue.start, true)} – {clock(issue.end, true)}
          </small>
          {lyric && <div lang="ja">{lyric}</div>}
        </div>
        {busy && live ? (
          <LivePitch hz={recording?.pitch} />
        ) : (
          <>
            <div className="pitchReadout">
              <span>{after ? "本次复练" : "原录音"}</span>
              <span>参考人声</span>
              {after && <span>原录音</span>}
              <small>色块为目标区间</small>
            </div>
            <PitchGraph
              track={after ?? before}
              reference={guide}
              previous={after ? before : undefined}
              start={0}
              length={length}
              position={position}
              issues={[target]}
            />
          </>
        )}
        <div className="retryBar">
          <small>含前后试听 · {(length / 1000).toFixed(2)} 秒</small>
          <label>
            <input
              type="checkbox"
              checked={loop}
              disabled={busy}
              onChange={(e) => {
                audio.pause();
                setLoop(e.target.checked);
              }}
            />
            循环试听
          </label>
        </div>
        <div className="retryListen">
          {listen("source", "参考人声", refAudio, refStart)}
          {listen("before", "原录音", original, from)}
          {listen("voice", "本次复练", voice, 0)}
        </div>
        {busy ? (
          <div className="retryStatus" role="status">
            {!recording
              ? "等待麦克风权限…"
              : waiting
                ? Math.ceil(-recording.elapsed / 1000) + " 秒后开唱"
                : "正在录制复练片段"}
          </div>
        ) : (
          voice && (
            <div className="retryResult" role="status">
              {!result
                ? "正在比较目标区间…"
                : result.error ||
                  delta?.warning ||
                  (delta && delta.change !== undefined && (
                    <>
                      <strong>
                        {delta.change === 0
                          ? "偏差持平"
                          : (delta.change > 0 ? "偏差减少 " : "偏差增加 ") +
                            Math.abs(delta.change) +
                            " 音分"}
                      </strong>
                      <div>
                        平均绝对偏差　{delta.previous} → {delta.current} 音分
                      </div>
                      <small>
                        共同可比 {(delta.overlap / 1000).toFixed(2)} 秒 ·
                        仅比较目标区间
                      </small>
                    </>
                  ))}
            </div>
          )
        )}
        <div className="retryBar">
          <label>
            <input
              type="checkbox"
              checked={follow}
              disabled={busy}
              onChange={(e) => setFollow(e.target.checked)}
            />
            跟随参考录制
          </label>
          <small>建议戴耳机，避免串音</small>
        </div>
        {audio.issue && <div role="alert">{audio.issue}</div>}
        <small>
          {saved
            ? "已另存到历史录音。"
            : "复练片段仅在本次窗口保留，另存不会覆盖原录音。"}
        </small>
      </div>
      <div className="modalActions">
        {busy ? (
          <button onClick={audio.stop}>
            <Square />
            {waiting ? "取消复练录音" : "停止复练录音"}
          </button>
        ) : (
          <>
            {voice && (
              <button onClick={persist} disabled={saving || saved}>
                <Save />
                {saved ? "已另存" : saving ? "保存中…" : "另存片段"}
              </button>
            )}
            <button className="retryRecord" disabled={saving} onClick={record}>
              <Mic2 />
              {voice ? "再练一次" : "录制片段"}
            </button>
          </>
        )}
      </div>
    </Modal>
  );
}
