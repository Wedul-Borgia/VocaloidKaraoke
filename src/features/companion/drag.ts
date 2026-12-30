import "./floating.css";
import {
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent,
} from "react";
import type { Position } from "./memory";
import { clampPosition, defaultPosition } from "./position";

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
  dock: "left" | "right" | null,
  stored: Position | null,
  commit: (position: Position) => void,
) {
  const drag = useRef<Gesture | null>(null);
  const suppress = useRef(false);
  const [live, setLive] = useState<Position | null>(null);
  const position = live ?? stored ?? defaultPosition(dock);
  function cancel() {
    drag.current = null;
    setLive(null);
  }
  const handlers = {
    onPointerDown(e: ReactPointerEvent<HTMLElement>) {
      if (!e.isPrimary || e.button !== 0 || drag.current) return;
      const actor = e.currentTarget.parentElement!.getBoundingClientRect();
      suppress.current = false;
      drag.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        width: Math.max(1, document.documentElement.clientWidth - actor.width),
        height: Math.max(
          1,
          document.documentElement.clientHeight - actor.height,
        ),
        origin: { x: actor.left, y: actor.top },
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
      g.moved = clampPosition({
        x: (g.origin.x + x) / g.width,
        y: (g.origin.y + y) / g.height,
      });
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
    style: {
      left: position.x * 100 + "%",
      top: position.y * 100 + "%",
      transform: `translate(${-position.x * 100}%, ${-position.y * 100}%)`,
    },
  };
}
