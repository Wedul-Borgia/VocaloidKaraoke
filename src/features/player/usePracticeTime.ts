import { useEffect, useRef } from "react";
import { localDay } from "../../domain/daily";
import { practiceDelta } from "../../domain/progress";

export function usePracticeTime(
  key: string,
  running: boolean,
  read: () => number,
  save?: (key: string, day: number, ms: number) => void,
) {
  const latest = useRef({ read, save });
  latest.current = { read, save };
  const enabled = running && !!save;
  useEffect(() => {
    if (!enabled || !save) return;
    const write = save;
    let pending = 0,
      day = localDay(Date.now()),
      last = performance.now(),
      position = latest.current.read(),
      visible = !document.hidden;
    function flush() {
      const ms = Math.round(pending);
      pending = 0;
      if (ms > 0) write(key, day, ms);
    }
    function sample() {
      const now = performance.now(),
        pos = latest.current.read(),
        today = localDay(Date.now());
      if (visible) pending += practiceDelta(now - last, pos - position);
      if (today !== day || pending >= 10000 || document.hidden) flush();
      day = today;
      last = now;
      position = pos;
      visible = !document.hidden;
    }
    const timer = window.setInterval(sample, 250);
    document.addEventListener("visibilitychange", sample);
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sample);
      window.removeEventListener("pagehide", flush);
      sample();
      flush();
    };
  }, [key, enabled]);
}
