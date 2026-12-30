import type { Position } from "./memory";

// Percentages of the viewport left over after subtracting the avatar.
export function clampPosition({ x, y }: Position): Position {
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
}

export function defaultPosition(side: "left" | "right" | null): Position {
  return side
    ? { x: side === "left" ? 0.04 : 0.96, y: 0.58 }
    : { x: 0.99, y: 0.98 };
}
