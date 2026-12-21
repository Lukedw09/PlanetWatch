/** Desktop left-column geometry. The same numbers are applied as inline styles. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HudContent {
  hasEvent: boolean;
  hasMoons: boolean;
}

export interface HudLayout {
  column: Box;
  orbit: Box;
  distance: Box;
  event: Box;
  moons: Box;
  phase: Box;
  dial: Box;
  controls: Box;
  readout: Box;
}

const COL_TOP = 46;
const COL_BOTTOM = 42;
const COL_LEFT = 16;
const GAP = 8;
const DIST_H = 56;
const EVENT_H = 40;
const MOON_H = 88;
const PHASE_H = 20;
const ORBIT_MIN = 108;
const ORBIT_PREF = 248;
const DIAL_MIN = 128;
const DIAL_PREF = 214;

export function controlsWidth(vw: number): number {
  if (vw <= 1200) return Math.min(460, Math.max(240, vw - 480));
  return Math.min(540, Math.max(320, vw - 560));
}

export function boxesOverlap(a: Box, b: Box): boolean {
  if (a.w <= 0 || a.h <= 0 || b.w <= 0 || b.h <= 0) return false;
  return a.x + a.w > b.x && b.x + b.w > a.x && a.y + a.h > b.y && b.y + b.h > a.y;
}

/**
 * Left column, top to bottom: orbit diagram, distance bar, event callout,
 * moon strip, phase readout, then a gap, then the compass flush to the bottom.
 * The column stops short of the centered time controls and of the planet.
 */
export function leftColumnLayout(vw: number, vh: number, content: HudContent): HudLayout {
  const controlsW = controlsWidth(vw);
  const controlsH = 118;
  const controls: Box = {
    x: (vw - controlsW) / 2,
    y: vh - 12 - controlsH,
    w: controlsW,
    h: controlsH,
  };
  const colW = Math.max(188, Math.min(360, controls.x - COL_LEFT - 14));
  const top = COL_TOP;
  const bottom = vh - COL_BOTTOM;
  const available = Math.max(0, bottom - top);

  const items: { h: number }[] = [{ h: DIST_H }];
  if (content.hasEvent) items.push({ h: EVENT_H });
  if (content.hasMoons) items.push({ h: MOON_H });
  items.push({ h: PHASE_H });
  const stackH = items.reduce((sum, item) => sum + item.h, 0) + GAP * (items.length - 1);
  const chrome = stackH + GAP * 2;

  let orbitH = ORBIT_PREF;
  let dialH = Math.min(DIAL_PREF, colW);
  let slack = available - chrome - orbitH - dialH;
  if (slack < 0) {
    const need = -slack;
    const dialCut = Math.min(need, Math.max(0, dialH - DIAL_MIN));
    dialH -= dialCut;
    const orbitCut = Math.min(need - dialCut, Math.max(0, orbitH - ORBIT_MIN));
    orbitH -= orbitCut;
    slack = available - chrome - orbitH - dialH;
  }
  if (slack < 0) {
    const shrink = Math.min(orbitH - 72, -slack);
    if (shrink > 0) orbitH -= shrink;
  }

  const column: Box = { x: COL_LEFT, y: top, w: colW, h: available };
  const orbit: Box = { x: COL_LEFT, y: top, w: colW, h: Math.max(72, orbitH) };

  let y = orbit.y + orbit.h + GAP;
  const distance: Box = { x: COL_LEFT, y, w: colW, h: DIST_H };
  y += DIST_H;
  const event: Box = { x: COL_LEFT, y: y + (content.hasEvent ? GAP : 0), w: colW, h: content.hasEvent ? EVENT_H : 0 };
  if (content.hasEvent) y = event.y + event.h;
  const moons: Box = { x: COL_LEFT, y: y + (content.hasMoons ? GAP : 0), w: colW, h: content.hasMoons ? MOON_H : 0 };
  if (content.hasMoons) y = moons.y + moons.h;
  const phase: Box = { x: COL_LEFT, y: y + GAP, w: colW, h: PHASE_H };

  const dialSide = Math.min(colW, Math.max(DIAL_MIN, dialH));
  let dialTop = bottom - dialSide;
  const minDialTop = phase.y + phase.h + GAP;
  if (dialTop < minDialTop) dialTop = minDialTop;
  const dial: Box = { x: COL_LEFT, y: dialTop, w: dialSide, h: dialSide };

  const readoutW = vw <= 1200 ? 250 : 292;
  const readoutTop = vw <= 1200 ? 118 : 128;
  const readout: Box = {
    x: vw - 20 - readoutW,
    y: readoutTop,
    w: readoutW,
    h: Math.max(80, vh - readoutTop - 14),
  };

  return { column, orbit, distance, event, moons, phase, dial, controls, readout };
}

/** Horizontal space the distance bar is allowed to occupy. It must stay left of the planet. */
export function distanceClearsPlanet(layout: HudLayout, vw: number): boolean {
  return layout.distance.x + layout.distance.w < vw / 2 - 48;
}
