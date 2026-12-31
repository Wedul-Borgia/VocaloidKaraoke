import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export function useVoice(canvas: RefObject<HTMLCanvasElement | null>, owner?: string) {
  const [status, setStatus] = useState<"off" | "pending" | "on" | "error">("off");
  const session = useRef<AbortController | null>(null);
  const stop = useCallback(() => {
    session.current?.abort();
    session.current = null;
    setStatus("off");
  }, []);
  useEffect(() => {
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [owner, stop]);
  const toggle = useCallback(async () => {
    if (session.current) return stop();
    const node = canvas.current;
    if (!node || !owner) return;
    const controller = session.current = new AbortController();
    const { signal } = controller;
    setStatus("pending");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const release = () => stream.getTracks().forEach(track => track.stop());
      if (signal.aborted) return release();
      signal.addEventListener("abort", release);
      stream.getAudioTracks()[0].addEventListener("ended", stop, {signal});
      const ctx = new AudioContext();
      signal.addEventListener("abort", () => { void ctx.close(); });
      await ctx.resume();
      if (signal.aborted) return;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const samples = new Float32Array(analyser.fftSize);
      let raf = 0, mouth = 0;
      function tick() {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += v * v;
        const level = Math.min(1, Math.max(0, (Math.sqrt(sum / samples.length) - 0.012) * 10));
        mouth += (level - mouth) * (level > mouth ? 0.55 : 0.23);
        node!.dataset.voice = mouth.toFixed(3);
        raf = requestAnimationFrame(tick);
      }
      signal.addEventListener("abort", () => {
        cancelAnimationFrame(raf);
        delete node.dataset.voice;
      });
      tick();
      setStatus("on");
    } catch {
      if (!signal.aborted) {
        stop();
        setStatus("error");
      }
    }
  }, [canvas, owner, stop]);
  return {status, toggle};
}
