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

/** Chrome under the orbit and above the compass when the event note and moon strip are both showing. */
function reservedChrome(): number {
  const stackH = DIST_H + EVENT_H + MOON_H + GAP * 2;
  return stackH + GAP * 2;
}

/**
 * Orbit height and compass side, identical for every planet.
 * The budget always includes the moon strip, so Mars, Jupiter, and Saturn
 * do not shrink the two diagrams. The orbit gives up height before the compass does.
 */
export function diagramSizes(room: number, colW: number): { orbitH: number; dial: number } {
  let dial = Math.min(DIAL_PREF, Math.max(0, colW));
  const orbitRoom = Math.max(0, room - dial);
  // The compass keeps its fixed side. Spare column height goes to the orbit map,
  // up to a square the width of the column, so the circles are not stranded in a short bar.
  let orbitH = Math.min(Math.max(ORBIT_PREF, Math.min(colW, orbitRoom)), orbitRoom);
  const excess = orbitH + dial - room;
  if (excess > 0) {
    const orbitCut = Math.min(excess, Math.max(0, orbitH - ORBIT_MIN));
    orbitH -= orbitCut;
    const rest = excess - orbitCut;
    if (rest > 0) dial = Math.max(DIAL_MIN, dial - rest);
  }
  if (orbitH + dial > room) {
    orbitH = Math.max(72, room - dial);
  }
  return { orbitH: Math.max(72, orbitH), dial: Math.max(72, dial) };
}

/**
 * Left column, top to bottom: orbit diagram, distance bar, event callout,
 * moon strip, then a gap, then the compass flush to the bottom.
 * The orbit and the compass keep one size at a given viewport, whether or
 * not this planet has moons. The column stops short of the time controls.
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
  const room = Math.max(0, available - reservedChrome());
  const fitted = diagramSizes(room, colW);
  const orbitH = fitted.orbitH;
  const dialH = fitted.dial;

  const column: Box = { x: COL_LEFT, y: top, w: colW, h: available };
  const orbit: Box = { x: COL_LEFT, y: top, w: colW, h: orbitH };

  let y = orbit.y + orbit.h + GAP;
  const distance: Box = { x: COL_LEFT, y, w: colW, h: DIST_H };
  y += DIST_H;
  const event: Box = { x: COL_LEFT, y: y + (content.hasEvent ? GAP : 0), w: colW, h: content.hasEvent ? EVENT_H : 0 };
  if (content.hasEvent) y = event.y + event.h;
  const moons: Box = { x: COL_LEFT, y: y + (content.hasMoons ? GAP : 0), w: colW, h: content.hasMoons ? MOON_H : 0 };
  if (content.hasMoons) y = moons.y + moons.h;

  const dialSide = Math.min(colW, dialH);
  let dialTop = bottom - dialSide;
  const minDialTop = y + GAP;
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

  return { column, orbit, distance, event, moons, dial, controls, readout };
}

/** Horizontal space the distance bar is allowed to occupy. It must stay left of the planet. */
export function distanceClearsPlanet(layout: HudLayout, vw: number): boolean {
  return layout.distance.x + layout.distance.w < vw / 2 - 48;
}
