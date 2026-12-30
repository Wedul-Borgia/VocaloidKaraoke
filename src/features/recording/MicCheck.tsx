import { useEffect, useRef, useState } from "react";
import { Mic2 } from "lucide-react";
import { Modal } from "../../components/Modal";
import { signalLevel, inputAdvice } from "../../domain/calibration";
import { requestMic } from "./capture";

type Reading = { db: number; elapsed: number; peak: number };
const decibel = (n: number) => (n <= -100 ? "低于 −99 dBFS" : n + " dBFS");

export function MicCheck({ close }: { close: () => void }) {
  const [pending, setPending] = useState(false);
  const [reading, setReading] = useState<Reading>();
  const [summary, setSummary] = useState<ReturnType<typeof inputAdvice>>();
  const [error, setError] = useState("");
  const session = useRef<AbortController | null>(null);
  function stop() {
    session.current?.abort();
    session.current = null;
    setPending(false);
    setReading(undefined);
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      session.current?.abort();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  async function start() {
    if (session.current) return;
    setError("");
    setPending(true);
    setSummary(undefined);
    const controller = new AbortController(),
      { signal } = controller;
    session.current = controller;
    try {
      const ctx = new AudioContext();
      signal.addEventListener("abort", () => void ctx.close(), { once: true });
      await ctx.resume();
      if (signal.aborted) return;
      const stream = await requestMic();
      const release = () => stream.getTracks().forEach((t) => t.stop());
      if (signal.aborted) {
        release();
        return;
      }
      signal.addEventListener("abort", release, { once: true });
      const mic = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      mic.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      const quiet: number[] = [],
        singing: number[] = [];
      const begin = performance.now();
      let peak = 0;
      setPending(false);
      setReading({ db: -100, elapsed: 0, peak });
      const timer = window.setInterval(() => {
        if (signal.aborted) return;
        const elapsed = performance.now() - begin;
        if (
          stream.getAudioTracks()[0]?.readyState !== "live" ||
          ctx.state !== "running"
        ) {
          setError("输入已中断，请检查麦克风。");
          stop();
          return;
        }
        analyser.getFloatTimeDomainData(samples);
        const level = signalLevel(samples);
        if (elapsed >= 200 && elapsed < 2000) quiet.push(level.db);
        if (elapsed >= 2200) {
          singing.push(level.db);
          peak = Math.max(peak, level.peak);
        }
        setReading({ elapsed, db: level.db, peak });
        if (elapsed >= 6000) {
          setSummary(inputAdvice(quiet, singing, peak));
          stop();
        }
      }, 50);
      signal.addEventListener(
        "abort",
        () => {
          clearInterval(timer);
          mic.disconnect();
          analyser.disconnect();
        },
        { once: true },
      );
    } catch (e) {
      if (signal.aborted) return;
      setError(
        e instanceof DOMException && e.name === "NotAllowedError"
          ? "未获得麦克风权限，请允许后重试。"
          : "无法检测输入，请检查设备和浏览器权限。",
      );
      stop();
    }
  }
  const running = pending || !!reading;
  return (
    <Modal
      title="麦克风检测"
      icon={Mic2}
      className="micCheck"
      close={() => {
        stop();
        close();
      }}
      closeLabel="关闭麦克风检测"
    >
      <p>
        先安静 2 秒测底噪，再用平时的音量唱 4 秒。只测电平，不保存或上传声音。
      </p>
      <div className="micTestLevel">
        <strong role="status">
          {pending
            ? "等待麦克风权限…"
            : reading
              ? reading.elapsed < 2000
                ? "请保持安静"
                : "现在请试唱"
              : summary
                ? "检测完成"
                : "准备好后开始检测"}
        </strong>
        {reading && (
          <span>{Math.ceil((6000 - reading.elapsed) / 1000)} 秒</span>
        )}
        <meter
          min={-80}
          max={0}
          low={-45}
          high={-6}
          optimum={-18}
          value={Math.max(-80, reading?.db ?? -80)}
          aria-label="输入电平"
        />
        {reading && (
          <small>
            {decibel(reading.db)}
            {reading.peak >= 0.99 ? " · 峰值接近上限" : ""}
          </small>
        )}
        {summary && (
          <>
            {summary.noise !== undefined && summary.voice !== undefined && (
              <small>
                环境底噪 {decibel(summary.noise)}　试唱 {decibel(summary.voice)}
              </small>
            )}
            <p>{summary.message}</p>
          </>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="modalActions">
        <button className="primary" onClick={running ? stop : start}>
          {running ? "停止检测" : summary ? "重新检测" : "开始检测"}
        </button>
      </div>
    </Modal>
  );
}
