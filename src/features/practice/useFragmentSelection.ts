import { useEffect, useRef, type PointerEvent, type MouseEvent } from "react";
import { glyphs } from "../../domain/lyrics/karaoke";
import type { Line } from "../../domain/types";
import type { Span } from "../../domain/fragment";

// Only measure a row on a deliberate drag or long press. Ruby annotations are not lyrics.
function hit(text: HTMLElement, x: number, y: number) {
  const nodes = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let index = 0,
    best = 0,
    distance = Infinity;
  for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
    if (node.parentElement?.closest("rt")) continue;
    let offset = 0;
    for (const char of glyphs(node.textContent ?? "")) {
      range.setStart(node, offset);
      offset += char.length;
      range.setEnd(node, offset);
      const rect = range.getBoundingClientRect();
      const d = Math.hypot(
        x - rect.left - rect.width / 2,
        y - rect.top - rect.height / 2,
      );
      if (d < distance) {
        distance = d;
        best = index;
      }
      index++;
    }
  }
  return best;
}
export function useFragmentSelection(
  lines: Line[],
  open: (line: Line, span: Span) => void,
) {
  const gesture = useRef<{
    text: HTMLElement;
    line: Line;
    x: number;
    y: number;
    touch: boolean;
    id: number;
    timer?: number;
  } | null>(null);
  const suppress = useRef(false);
  function cancel() {
    window.clearTimeout(gesture.current?.timer);
    gesture.current = null;
  }
  useEffect(() => cancel, []);
  return {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      cancel();
      suppress.current = false;
      const text = (e.target as Element).closest<HTMLElement>(".lineJapanese");
      const row = text?.closest<HTMLElement>("[data-row]");
      const line = row && lines[Number(row.dataset.row)];
      if (!text || !line?.jp.trim()) return;
      const x = e.clientX,
        y = e.clientY,
        touch = e.pointerType !== "mouse";
      gesture.current = { text, line, x, y, touch, id: e.pointerId };
      if (touch)
        gesture.current.timer = window.setTimeout(() => {
          cancel();
          suppress.current = true;
          const from = hit(text, x, y);
          open(line, { from, to: from });
        }, 450);
      else text.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const g = gesture.current;
      if (g?.touch && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 9)
        cancel();
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      const g = gesture.current;
      if (!g || g.id !== e.pointerId) return;
      cancel();
      if (g.touch || Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return;
      suppress.current = true;
      open(g.line, {
        from: hit(g.text, g.x, g.y),
        to: hit(g.text, e.clientX, e.clientY),
      });
    },
    onPointerCancel: cancel,
    onContextMenu(e: MouseEvent) {
      if (gesture.current?.touch || suppress.current) e.preventDefault();
    },
    onClickCapture(e: MouseEvent) {
      if (suppress.current && e.detail) {
        e.stopPropagation();
        e.preventDefault();
      }
      suppress.current = false;
    },
  };
}
