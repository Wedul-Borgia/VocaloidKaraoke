import { useEffect, useRef, useState } from "react";
import { localFile } from "../../browser/store";
import { bounds } from "../../domain/practice";
import type { Line, Version } from "../../domain/model";

export function useExampleAudio(pause: () => void) {
  const [active, setActive] = useState<Line>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  function stop() {
    current.current?.abort();
    current.current = null;
    setActive(undefined);
    setLoading(false);
    setError("");
  }
  useEffect(() => {
    const interrupt = () => current.current && stop();
    document.addEventListener("play", interrupt, true);
    document.addEventListener("visibilitychange", interrupt);
    return () => {
      current.current?.abort();
      document.removeEventListener("play", interrupt, true);
      document.removeEventListener("visibilitychange", interrupt);
    };
  }, []);
  async function toggle(v: Version, line: Line) {
    stop();
    if (active === line) return;
    pause();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    setActive(line);
    setLoading(true);
    function fail(message: string) {
      if (signal.aborted) return;
      stop();
      setError(message);
    }
    try {
      const file = await localFile(v.key);
      if (signal.aborted) return;
      if (!file) return fail("找不到本地媒体，请打开例句并重新关联文件。");
      const audio = new Audio();
      const url = URL.createObjectURL(file);
      let timer: number | undefined;
      const finish = () => {
        if (!signal.aborted) stop();
      };
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          audio.pause();
          audio.removeAttribute("src");
          audio.load();
          URL.revokeObjectURL(url);
        },
        { once: true },
      );
      audio.onended = finish;
      audio.onerror = () => fail("无法播放例句，请检查文件格式。");
      audio.onloadedmetadata = () => {
        if (signal.aborted) return;
        const segment = bounds(
          v.lines,
          line,
          v.lyricLeadMs ?? 0,
          audio.duration * 1000,
        );
        if (!segment || !Number.isFinite(segment.b))
          return fail("例句时间无效，请检查歌词时间轴。");
        audio.currentTime = segment.a / 1000;
        const check = () => {
          if (signal.aborted) return;
          clearTimeout(timer);
          const left = segment.b - audio.currentTime * 1000;
          if (left <= 5) return finish();
          if (!audio.paused)
            timer = window.setTimeout(check, Math.max(25, left));
        };
        audio.onplaying = () => {
          if (!signal.aborted) {
            setLoading(false);
            check();
          }
        };
        audio.ontimeupdate = check;
        void audio.play().catch(() => fail("无法播放例句，请重试或打开原曲。"));
      };
      audio.src = url;
    } catch {
      fail("读取例句失败，请检查本地媒体。");
    }
  }
  return { active, loading, error, toggle, stop };
}
