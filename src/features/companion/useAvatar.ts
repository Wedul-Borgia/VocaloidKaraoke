import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import type { LocalModel } from "./local";
import type { VocalFrame } from "./performance";

// A canvas belongs to a single WebGL context. Its owner keys it by model and resolution.
export function useAvatar(
  canvas: RefObject<HTMLCanvasElement | null>,
  model: LocalModel | null,
  limit: number,
  onReady: (bytes: number) => void,
  onError: (error: unknown) => void,
  frame?: (now: number) => VocalFrame,
) {
  const performanceFrame = useRef(frame);
  useLayoutEffect(() => {
    performanceFrame.current = frame;
  }, [frame]);
  const error = useRef(onError);
  error.current = onError;
  useEffect(() => {
    const node = canvas.current;
    onReady(0);
    if (!node || !model) return;
    const controller = new AbortController();
    const fail = (reason: unknown) => {
      if (controller.signal.aborted) return;
      controller.abort();
      error.current(reason);
    };
    import("./render")
      .then(({ render }) =>
        render(
          node,
          { model, limit },
          controller.signal,
          onReady,
          fail,
          (now) => performanceFrame.current?.(now),
        ),
      )
      .catch(fail);
    return () => controller.abort();
  }, [canvas, model, limit, onReady]);
}
