export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Leader {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

/** Where a ray from the box center toward a point leaves the box. */
export function edgePoint(box: Box, towardX: number, towardY: number): { x: number; y: number } {
  const c = center(box);
  const dx = towardX - c.x;
  const dy = towardY - c.y;
  if (dx === 0 && dy === 0) return c;
  let t = Infinity;
  if (dx !== 0) t = Math.min(t, (dx > 0 ? box.x + box.w - c.x : box.x - c.x) / dx);
  if (dy !== 0) t = Math.min(t, (dy > 0 ? box.y + box.h - c.y : box.y - c.y) / dy);
  return { x: c.x + dx * t, y: c.y + dy * t };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** A short pointer from the clicked value to the card. Omitted when the two boxes meet. */
export function leaderLine(from: Box, to: Box): Leader | null {
  if (from.w <= 0 || from.h <= 0 || to.w <= 0 || to.h <= 0) return null;
  if (overlaps(from, to)) return null;
  const a = edgePoint(from, center(to).x, center(to).y);
  const b = edgePoint(to, center(from).x, center(from).y);
  if (Math.hypot(b.x - a.x, b.y - a.y) < 8) return null;
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}
