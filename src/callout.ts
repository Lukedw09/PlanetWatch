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

function overlapsX(left: number, width: number, box: Box): boolean {
  return left < box.x + box.w && left + width > box.x;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Point on the card's vertical edge that faces the anchor.
 * A card shifted up to clear the time bar still meets the readout on that edge,
 * not on the card's top or bottom.
 */
function facingEdge(anchor: Box, card: Box): { x: number; y: number } | null {
  const y = clamp(center(anchor).y, card.y + 10, card.y + card.h - 10);
  if (card.x + card.w <= anchor.x + 4) return { x: card.x + card.w, y };
  if (card.x >= anchor.x + anchor.w - 4) return { x: card.x, y };
  return null;
}

/** A short pointer from the clicked value to the card. Omitted when the two boxes meet. */
export function leaderLine(from: Box, to: Box): Leader | null {
  if (from.w <= 0 || from.h <= 0 || to.w <= 0 || to.h <= 0) return null;
  if (overlaps(from, to)) return null;
  const pinned = facingEdge(from, to);
  const b = pinned ?? edgePoint(to, center(from).x, center(from).y);
  const a = edgePoint(from, b.x, b.y);
  if (Math.hypot(b.x - a.x, b.y - a.y) < 8) return null;
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
}

export interface ExplainPlacement {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

/** Vertical band that does not intersect the controls when the card shares their x-range. */
function verticalSlot(
  left: number,
  width: number,
  controls: Box | null,
  margin: number,
  vh: number,
): { ceiling: number; floor: number } {
  const ceiling = margin;
  const floor = vh - margin;
  if (!controls || !overlapsX(left, width, controls)) return { ceiling, floor };
  const above = controls.y - margin;
  const below = controls.y + controls.h + margin;
  const spaceAbove = above - margin;
  const spaceBelow = floor - below;
  if (spaceAbove >= spaceBelow && spaceAbove > 0) return { ceiling, floor: Math.min(floor, above) };
  if (spaceBelow > 0) return { ceiling: Math.max(margin, below), floor };
  return { ceiling, floor: Math.max(margin + 96, Math.min(floor, above)) };
}

/**
 * Park the explainer to the left of the clicked value when it fits, and keep the
 * card clear of the time-controls rectangle. A bottom bar pushes the card up.
 * A side column (narrow layout) moves it beside the controls when the free
 * band above them is too short to read.
 */
export function placeExplainCard(opts: {
  anchor: Box;
  cardWidth: number;
  cardHeight: number;
  viewportW: number;
  viewportH: number;
  controls: Box | null;
  margin?: number;
}): ExplainPlacement {
  const margin = opts.margin ?? 12;
  const vw = opts.viewportW;
  const vh = opts.viewportH;
  const width = Math.min(opts.cardWidth, Math.max(160, vw - margin * 2));
  const controls =
    opts.controls && opts.controls.w > 1 && opts.controls.h > 1 ? opts.controls : null;

  let left = opts.anchor.x - width - 28;
  if (left < margin) left = Math.min(vw - width - margin, opts.anchor.x + opts.anchor.w + 18);
  left = clamp(left, margin, Math.max(margin, vw - width - margin));

  let band = verticalSlot(left, width, controls, margin, vh);
  if (controls && band.floor - band.ceiling < 160) {
    const candidates = [
      controls.x - margin - width,
      controls.x + controls.w + margin,
      margin,
      vw - width - margin,
    ];
    for (const x of candidates) {
      if (x < margin || x + width > vw - margin) continue;
      const next = verticalSlot(x, width, controls, margin, vh);
      if (next.floor - next.ceiling > band.floor - band.ceiling + 24) {
        left = x;
        band = next;
      }
    }
  }

  const available = Math.max(96, band.floor - band.ceiling);
  const height = Math.min(Math.max(opts.cardHeight, 1), available);
  let top = opts.anchor.y - 8;
  if (top + height > band.floor) top = band.floor - height;
  if (top < band.ceiling) top = band.ceiling;
  return { left, top, width, maxHeight: Math.max(96, band.floor - top) };
}
