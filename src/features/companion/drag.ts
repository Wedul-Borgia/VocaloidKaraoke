import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent,
} from "react";
import type { Position } from "./memory";
import { clampPosition, type Bounds } from "./position";

type Gesture = {
  id: number;
  startX: number;
  startY: number;
  width: number;
  height: number;
  origin: Position;
  moved?: Position;
};
export function useCompanionDrag(
  selector: string,
  bounds: Bounds,
  stored: Position | null,
  commit: (position: Position) => void,
) {
  const drag = useRef<Gesture | null>(null);
  const suppress = useRef(false);
  const [live, setLive] = useState<Position | null>(null);
  const position = live ?? (stored && clampPosition(stored, bounds));
  function cancel() {
    drag.current = null;
    setLive(null);
  }
  const handlers = {
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0 || drag.current) return;
      const container = e.currentTarget.closest(selector);
      if (!container) return;
      const box = container.getBoundingClientRect();
      const actor = e.currentTarget.parentElement!.getBoundingClientRect();
      suppress.current = false;
      drag.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        width: box.width,
        height: box.height,
        origin: {
          x: (actor.left - box.left) / box.width,
          y: (actor.top - box.top) / box.height,
        },
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: ReactPointerEvent<HTMLElement>) {
      const g = drag.current;
      if (!g || e.pointerId !== g.id) return;
      const x = e.clientX - g.startX,
        y = e.clientY - g.startY;
      if (!g.moved && Math.hypot(x, y) < 6) return;
      suppress.current = true;
      g.moved = clampPosition(
        { x: g.origin.x + x / g.width, y: g.origin.y + y / g.height },
        bounds,
      );
      setLive(g.moved);
    },
    onPointerUp(e: ReactPointerEvent<HTMLElement>) {
      const g = drag.current;
      if (!g || g.id !== e.pointerId) return;
      if (g.moved) commit(g.moved);
      cancel();
    },
    onLostPointerCapture: cancel,
    onPointerCancel: cancel,
    onClickCapture(e: MouseEvent<HTMLElement>) {
      if (suppress.current && e.detail !== 0) {
        e.preventDefault();
        e.stopPropagation();
      }
      suppress.current = false;
    },
  };
  return {
    handlers,
    dragging: !!live,
    position,
    style: position
      ? {
          left: position.x * 100 + "%",
          top: position.y * 100 + "%",
          right: "auto",
          bottom: "auto",
        }
      : undefined,
  };
}
