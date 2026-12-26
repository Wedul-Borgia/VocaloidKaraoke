import { useLayoutEffect, useRef, type KeyboardEvent } from "react";

// Measure the buttons themselves so font loading, counts and narrow layouts
// keep the marker aligned. CSS can retarget its transform mid-transition.
export function useSelectionTrack<T extends HTMLElement>(
  selected: string | number,
) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const bar = ref.current!;
    const active = bar.querySelector<HTMLElement>(
      ':scope > button:is([aria-current="page"],[aria-pressed="true"])',
    );
    if (!active) return;
    function update() {
      if (!active?.offsetWidth) return;
      bar.style.setProperty(
        "--selection",
        `translateX(${active.offsetLeft}px) scaleX(${active.offsetWidth / 64})`,
      );
    }
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    for (const item of bar.children) observer.observe(item);
    return () => observer.disconnect();
  }, [selected]);
  return ref;
}

export function moveSelection(e: KeyboardEvent<HTMLElement>) {
  if (
    e.defaultPrevented ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.shiftKey ||
    e.nativeEvent.isComposing
  )
    return;
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>(
      ":scope > button:enabled",
    ),
  );
  const index = buttons.indexOf(e.target as HTMLButtonElement);
  if (index < 0) return;
  const count = buttons.length;
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? count - 1
        : (index + (e.key === "ArrowRight" ? 1 : -1) + count) % count;
  e.preventDefault();
  e.stopPropagation();
  buttons[next].focus({ preventScroll: true });
  if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth)
    buttons[next].scrollIntoView({ block: "nearest", inline: "nearest" });
  buttons[next].click();
}
