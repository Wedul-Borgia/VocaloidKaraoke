import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Line } from "../../domain/model";
import { motionPreference } from "../../browser/motion";
import { glyphs } from "../../domain/lyrics/karaoke";

// Keep only the outgoing line of a forward handoff. A seek or reversal
// discards it before the next render, even inside the 150ms fade.
export function useCaptionTransition(current?: Line, preview?: Line) {
  const [pair, setPair] = useState({
    current,
    preview,
    leaving: undefined as Line | undefined,
    promoted: false,
  });
  const changed = pair.current?.id !== current?.id;
  if (changed || pair.preview?.id !== preview?.id) {
    const promoted = changed
      ? !!current && current.id === pair.preview?.id
      : pair.promoted;
    const leaving = changed ? pair.current : pair.leaving;
    setPair({
      current,
      preview,
      promoted,
      leaving:
        promoted && leaving?.id !== preview?.id && !motionPreference().matches
          ? leaving
          : undefined,
    });
  }
  useLayoutEffect(() => {
    if (!pair.leaving) return;
    // A media change cancels the CSS exit without firing animationend.
    const media = motionPreference();
    const clear = () =>
      setPair((prev) =>
        prev.leaving ? { ...prev, leaving: undefined } : prev,
      );
    if (media.matches) {
      clear();
      return;
    }
    media.addEventListener("change", clear, { once: true });
    return () => media.removeEventListener("change", clear);
  }, [pair.leaving]);
  return {
    leaving: pair.leaving,
    promoted: pair.promoted,
    finish: () => setPair((prev) => ({ ...prev, leaving: undefined })),
  };
}

// Keep Latin words together, including contractions. All other text uses
// the same grapheme boundaries and UTF-16 offsets as the karaoke renderer.
function captionUnits(text: string) {
  const words = text.split(
    /([\p{Script=Latin}\d]+(?:['’-][\p{Script=Latin}\d]+)*)/u,
  );
  let offset = 0;
  return words
    .flatMap((part, i) => (i % 2 ? [part] : glyphs(part)))
    .map((value) => {
      const start = offset;
      offset += value.length;
      return { value, start };
    });
}

export function useCaptionReveal<T extends HTMLElement>(
  lineId?: string,
  text = "",
  startDelay = 0,
) {
  const ref = useRef<T>(null);
  const units = useMemo(() => captionUnits(text), [text]);
  useLayoutEffect(() => {
    const row = ref.current;
    const media = motionPreference();
    if (!lineId || !row || media.matches) return;
    // The base glyphs and ruby keep their own colour timings. Only the
    // entrance is shared by all offsets within the same word.
    const delays: number[] = [];
    let delay = startDelay;
    for (const { value, start } of units) {
      if (!value.trim()) continue;
      for (let i = 0; i < value.length; i++) delays[start + i] = delay;
      delay += 45;
    }
    const start = document.timeline.currentTime;
    const animations = new Map<HTMLElement, Animation>();
    const reveal = () => {
      for (const char of row.querySelectorAll<HTMLElement>("[data-offset]")) {
        if (animations.has(char)) continue;
        const delay = delays[Number(char.dataset.offset)];
        if (delay === undefined) continue;
        const animation = char.animate(
          [
            { opacity: 0, transform: "translateY(22px)", filter: "blur(6px)" },
            { opacity: 1, transform: "translateY(0px)", filter: "blur(0px)" },
          ],
          {
            duration: 520,
            delay,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            fill: "backwards",
          },
        );
        if (start !== null) animation.startTime = start;
        animations.set(char, animation);
      }
    };
    reveal();
    // The tokenizer can replace glyphs with ruby after the first paint.
    // Join new glyphs to the original timeline without restarting on seeks.
    const karaoke = row.querySelector(".karaoke");
    const observer = karaoke ? new MutationObserver(reveal) : null;
    if (karaoke) observer?.observe(karaoke, { childList: true, subtree: true });
    const timeout =
      observer && window.setTimeout(() => observer.disconnect(), delay + 520);
    const stop = () => {
      if (timeout !== null) clearTimeout(timeout);
      observer?.disconnect();
      animations.forEach((animation) => animation.cancel());
      animations.clear();
    };
    media.addEventListener("change", stop, { once: true });
    return () => {
      media.removeEventListener("change", stop);
      stop();
    };
  }, [lineId, units, startDelay]);
  return { ref, units };
}

export const CaptionText = memo(function CaptionText({
  id,
  text,
  startDelay,
}: {
  id?: string;
  startDelay?: number;
  text: string;
}) {
  const { ref, units } = useCaptionReveal<HTMLSpanElement>(
    id,
    text,
    startDelay,
  );
  return (
    <span ref={ref}>
      {units.map(({ value, start }) =>
        value.trim() ? (
          <span key={start} data-offset={start}>
            {value}
          </span>
        ) : (
          value
        ),
      )}
    </span>
  );
});
