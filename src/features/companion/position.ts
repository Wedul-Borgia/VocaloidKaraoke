import type { Position } from "./memory";
export type Bounds = { minX: number; maxX: number; maxY: number };
export function clampPosition(
  { x, y }: Position,
  { minX, maxX, maxY }: Bounds,
): Position {
  return {
    x: Math.min(maxX, Math.max(minX, x)),
    y: Math.min(maxY, Math.max(0, y)),
  };
}
export const homeBounds = { minX: 0.39, maxX: 0.665, maxY: 0.3 };
export const stageBounds = { minX: 0, maxX: 0.69, maxY: 0.43 };
