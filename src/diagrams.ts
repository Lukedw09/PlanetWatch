import {
  ApsisKind,
  Body,
  EclipticLongitude,
  HourAngle,
  NextPlanetApsis,
  SearchPlanetApsis,
} from "astronomy-engine";
import {
  AU_KM,
  SATURN_RING_OUTER_KM,
  add,
  cross,
  dot,
  lengthOf,
  makeObserver,
  norm,
  planetSubsolarSurface,
  profile,
  projectSky,
  scale,
  skyAxes,
  sub,
  type Location,
  type PlanetSnapshot,
  type Vec3,
} from "./ephemeris";
import { earthCompassSnapshot, earthWiggle, isEarthSnapshot, subsolarSurfaceDirection, type EarthWiggle } from "./earth";
import { drawPlanetIcon } from "./icons";
import { screenPoleAngle } from "./orient";
import { terminatorShade, terminatorSoftness } from "./shade";

function resize(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w < 2 || h < 2) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const bw = Math.floor(w * dpr);
  const bh = Math.floor(h * dpr);
  if (canvas.width !== bw || canvas.height !== bh) {
    canvas.width = bw;
    canvas.height = bh;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

/** Screen radii for the orbit diagram. Outer planets keep true angles and park Earth at half the planet's orbit so the Sun and Earth stay apart. */
export function diagramOrbitRadii(
  kind: "inner" | "outer",
  earthAu: number,
  planetAu: number,
): { earth: number; planet: number } {
  if (kind === "outer") return { earth: planetAu * 0.5, planet: planetAu };
  return { earth: earthAu, planet: planetAu };
}

const EARTH_DISK_PX = 10;
const HORIZON_CONE_PX = 11;
const ORBIT_SAMPLES = 180;

const ORBIT_PERIOD_DAYS: Partial<Record<Body, number>> = {
  [Body.Mercury]: 88,
  [Body.Venus]: 225,
  [Body.Earth]: 366,
  [Body.Mars]: 687,
  [Body.Jupiter]: 4333,
  [Body.Saturn]: 10760,
  [Body.Uranus]: 30687,
  [Body.Neptune]: 60190,
};

export interface OrbitShape {
  /** Semi-major axis in AU. */
  a: number;
  e: number;
  /** Longitude of perihelion, radians, ecliptic of date. */
  perihelionLonRad: number;
  perihelionAu: number;
  aphelionAu: number;
}

export interface OrbitPoint {
  x: number;
  y: number;
}

export interface OrbitScreenLayout {
  cx: number;
  cy: number;
  scale: number;
  earth: OrbitPoint;
  planet: OrbitPoint;
  observer: OrbitPoint;
  zenith: OrbitPoint;
  hourAngleHours: number;
  earthShape: OrbitShape;
  planetShape: OrbitShape;
  earthLonRad: number;
  planetLonRad: number;
}

const shapeCache = new Map<Body, { stamp: number; shape: OrbitShape }>();

function eclipticLonRad(body: Body, date: Date): number {
  return (EclipticLongitude(body, date) * Math.PI) / 180;
}

/** Heliocentric radius on a Kepler ellipse with the Sun at the focus. */
export function ellipseRadiusAu(shape: OrbitShape, lonRad: number): number {
  const e = shape.e;
  return (shape.a * (1 - e * e)) / (1 + e * Math.cos(lonRad - shape.perihelionLonRad));
}

export function ellipsePoint(shape: OrbitShape, lonRad: number, aScreen = shape.a): OrbitPoint {
  const scaled: OrbitShape = { ...shape, a: aScreen };
  const r = ellipseRadiusAu(scaled, lonRad);
  return { x: r * Math.cos(lonRad), y: r * Math.sin(lonRad) };
}

function nearbyApsides(body: Body, date: Date): { peri: ReturnType<typeof SearchPlanetApsis>; apo: ReturnType<typeof SearchPlanetApsis> } {
  const periodDays = ORBIT_PERIOD_DAYS[body] ?? 366;
  const start = new Date(date.getTime() - periodDays * 1.05 * 86400000);
  const first = SearchPlanetApsis(body, start);
  const second = NextPlanetApsis(body, first);
  const peri = first.kind === ApsisKind.Pericenter ? first : second;
  const apo = first.kind === ApsisKind.Apocenter ? first : second;
  return { peri, apo };
}

/** Osculating-scale Kepler elements from the surrounding perihelion and aphelion. */
export function planetOrbitShape(body: Body, date: Date): OrbitShape {
  const stamp = Math.floor(date.getTime() / 86400000);
  const cached = shapeCache.get(body);
  if (cached && cached.stamp === stamp) return cached.shape;
  const { peri, apo } = nearbyApsides(body, date);
  const q = peri.dist_au;
  const Q = apo.dist_au;
  const shape: OrbitShape = {
    a: (q + Q) / 2,
    e: (Q - q) / (Q + q),
    perihelionLonRad: eclipticLonRad(body, peri.time.date),
    perihelionAu: q,
    aphelionAu: Q,
  };
  shapeCache.set(body, { stamp, shape });
  return shape;
}

/** Apparent solar hour angle in hours: 0 at local noon, 6 near sunset, 12 at midnight, 18 near sunrise. */
export function solarHourAngleHours(date: Date, loc: Location): number {
  return HourAngle(Body.Sun, date, makeObserver(loc));
}

/**
 * Canvas angle of the observer on Earth's limb after +x is aligned with the Sun.
 * Earth rotates counter-clockwise from the north ecliptic pole, and canvas +y
 * points down, so sunset (hour angle 6) sits at canvas angle −π/2.
 */
export function observerLimbCanvasAngle(hourAngleHours: number): number {
  return -(hourAngleHours / 24) * Math.PI * 2;
}

export function observerLimbLocal(hourAngleHours: number, earthRadius: number): OrbitPoint {
  const angle = observerLimbCanvasAngle(hourAngleHours);
  return { x: Math.cos(angle) * earthRadius, y: Math.sin(angle) * earthRadius };
}

/** Map a Sun-aligned Earth-local canvas offset into diagram screen pixels. */
export function earthLocalToScreen(
  earth: OrbitPoint,
  sunAng: number,
  local: OrbitPoint,
): OrbitPoint {
  const c = Math.cos(sunAng);
  const s = Math.sin(sunAng);
  return {
    x: earth.x + local.x * c + local.y * s,
    y: earth.y - local.x * s + local.y * c,
  };
}

export function eclipticToScreen(point: OrbitPoint, cx: number, cy: number, scale: number): OrbitPoint {
  return { x: cx + point.x * scale, y: cy - point.y * scale };
}

function liveEllipsePoint(body: Body, date: Date, aScreen: number): { point: OrbitPoint; lonRad: number; shape: OrbitShape } {
  const shape = planetOrbitShape(body, date);
  const lonRad = eclipticLonRad(body, date);
  return { point: ellipsePoint(shape, lonRad, aScreen), lonRad, shape };
}

export function orbitDiagramLayout(
  snap: PlanetSnapshot,
  loc: Location,
  width: number,
  height: number,
  caption = false,
): OrbitScreenLayout {
  const earthShape = planetOrbitShape(Body.Earth, snap.date);
  const earthOnly = snap.id === "earth";
  const planetBody = earthOnly ? Body.Earth : profile(snap.id).body;
  const planetShape = earthOnly ? earthShape : planetOrbitShape(planetBody, snap.date);
  const radii = earthOnly
    ? { earth: earthShape.a, planet: earthShape.a }
    : diagramOrbitRadii(profile(snap.id).kind, earthShape.a, planetShape.a);
  const earthLive = liveEllipsePoint(Body.Earth, snap.date, radii.earth);
  const planetLive = liveEllipsePoint(planetBody, snap.date, radii.planet);
  const captionH = caption ? 34 : 0;
  const fit =
    Math.max(radii.earth * (1 + earthShape.e), radii.planet * (1 + planetShape.e), Math.hypot(earthLive.point.x, earthLive.point.y), Math.hypot(planetLive.point.x, planetLive.point.y)) ||
    1;
  const span = Math.max(64, Math.min(width - 12, height - captionH - 8) - 44);
  const diameter = Math.min(180, span);
  const scale = diameter / 2 / fit;
  const cx = width * 0.5;
  const cy = captionH + (height - captionH) * 0.5;
  const earth = eclipticToScreen(earthLive.point, cx, cy, scale);
  const planet = eclipticToScreen(planetLive.point, cx, cy, scale);
  const earthAng = Math.atan2(earthLive.point.y, earthLive.point.x);
  const sunAng = earthAng + Math.PI;
  const hourAngleHours = solarHourAngleHours(snap.date, loc);
  const observer = earthLocalToScreen(earth, sunAng, observerLimbLocal(hourAngleHours, EARTH_DISK_PX));
  const zenithLocal = observerLimbLocal(hourAngleHours, 1);
  const zenithScreen = earthLocalToScreen({ x: 0, y: 0 }, sunAng, zenithLocal);
  return {
    cx,
    cy,
    scale,
    earth,
    planet,
    observer,
    zenith: zenithScreen,
    hourAngleHours,
    earthShape,
    planetShape,
    earthLonRad: earthLive.lonRad,
    planetLonRad: planetLive.lonRad,
  };
}

/** True when the planet sits in the observer's 180° above-horizon half-plane. */
export function planetAboveHorizonCone(layout: OrbitScreenLayout): boolean {
  const dx = layout.planet.x - layout.observer.x;
  const dy = layout.planet.y - layout.observer.y;
  return dx * layout.zenith.x + dy * layout.zenith.y > 0;
}

function strokeOrbitEllipse(
  ctx: CanvasRenderingContext2D,
  shape: OrbitShape,
  aScreen: number,
  cx: number,
  cy: number,
  scale: number,
): void {
  ctx.beginPath();
  for (let i = 0; i <= ORBIT_SAMPLES; i++) {
    const lon = (i / ORBIT_SAMPLES) * Math.PI * 2;
    const p = eclipticToScreen(ellipsePoint(shape, lon, aScreen), cx, cy, scale);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawHorizonCone(ctx: CanvasRenderingContext2D, hourAngleHours: number): void {
  const limb = observerLimbLocal(hourAngleHours, EARTH_DISK_PX);
  const zenithAng = observerLimbCanvasAngle(hourAngleHours);
  const fade = ctx.createRadialGradient(limb.x, limb.y, 0.4, limb.x, limb.y, HORIZON_CONE_PX);
  fade.addColorStop(0, "rgba(252, 228, 180, 0.42)");
  fade.addColorStop(0.55, "rgba(252, 228, 180, 0.16)");
  fade.addColorStop(1, "rgba(252, 228, 180, 0)");
  ctx.fillStyle = fade;
  ctx.beginPath();
  ctx.moveTo(limb.x, limb.y);
  ctx.arc(limb.x, limb.y, HORIZON_CONE_PX, zenithAng - Math.PI / 2, zenithAng + Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(252, 228, 180, 0.28)";
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = "#fce4b4";
  ctx.beginPath();
  ctx.arc(limb.x, limb.y, 1.45, 0, Math.PI * 2);
  ctx.fill();
}

export function poleAngle(north: Vec3, toEarth: Vec3): number {
  const front = norm(toEarth);
  const celestial: Vec3 = { x: 0, y: 0, z: 1 };
  const cel = sub(celestial, scale(front, dot(celestial, front)));
  const pole = sub(norm(north), scale(front, dot(norm(north), front)));
  if (lengthOf(cel) < 1e-6 || lengthOf(pole) < 1e-6) return 0;
  const c = norm(cel);
  const p = norm(pole);
  const east = scale(norm(cross(c, front)), -1);
  return Math.atan2(dot(p, east), dot(p, c));
}

export function drawOrbit(
  canvas: HTMLCanvasElement,
  snap: PlanetSnapshot,
  loc: Location,
  opts?: { caption?: boolean; earthWiggle?: EarthWiggle },
): void {
  const ctx = resize(canvas);
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const caption = opts?.caption ?? false;
  const captionH = caption ? 34 : 0;
  const layout = orbitDiagramLayout(snap, loc, w, h, caption);
  const earthOnly = snap.id === "earth";
  const radii = earthOnly
    ? { earth: layout.earthShape.a, planet: layout.earthShape.a }
    : diagramOrbitRadii(profile(snap.id).kind, layout.earthShape.a, layout.planetShape.a);
  const earthAng = layout.earthLonRad;
  const planetAng = layout.planetLonRad;
  const earthOrbitR = Math.hypot(layout.earth.x - layout.cx, layout.earth.y - layout.cy) / layout.scale;
  const planetOrbitR = Math.hypot(layout.planet.x - layout.cx, layout.planet.y - layout.cy) / layout.scale;
  const wiggle = opts?.earthWiggle ?? earthWiggle(-1, true);
  const at = (angle: number, radius: number): [number, number] => [
    layout.cx + Math.cos(angle) * radius * layout.scale,
    layout.cy - Math.sin(angle) * radius * layout.scale,
  ];

  ctx.strokeStyle = "rgba(204, 204, 168, 0.55)";
  ctx.lineWidth = 1.35;
  strokeOrbitEllipse(ctx, layout.earthShape, radii.earth, layout.cx, layout.cy, layout.scale);
  if (!earthOnly) strokeOrbitEllipse(ctx, layout.planetShape, radii.planet, layout.cx, layout.cy, layout.scale);
  ctx.fillStyle = "#f8f090";
  ctx.beginPath();
  ctx.arc(layout.cx, layout.cy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d8d8c8";
  ctx.font = "13px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Sun", layout.cx + 12, layout.cy - 14);

  const sunAng = earthAng + Math.PI;
  ctx.save();
  ctx.translate(layout.earth.x + wiggle.x, layout.earth.y + wiggle.y);
  ctx.rotate(-sunAng + wiggle.rot);
  ctx.scale(wiggle.scale, wiggle.scale);
  ctx.fillStyle = "#14243c";
  ctx.beginPath();
  ctx.arc(0, 0, EARTH_DISK_PX, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7eb6ea";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, EARTH_DISK_PX, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  drawHorizonCone(ctx, layout.hourAngleHours);
  ctx.restore();
  ctx.font = "13px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const placeName = (text: string, angle: number, orbitRadius: number): void => {
    const nudge = 22 / layout.scale;
    const width = ctx.measureText(text).width;
    let [x, y] = at(angle, orbitRadius + nudge);
    const clipped =
      x - width / 2 < 4 || x + width / 2 > w - 4 || y < 10 || y > h - captionH - 6;
    if (clipped) [x, y] = at(angle, Math.max(0, orbitRadius - nudge));
    ctx.fillText(text, x, y);
  };
  ctx.fillStyle = "#e4e4e4";
  placeName("Earth", earthAng, earthOrbitR);

  if (!earthOnly) {
    const bodyR = snap.id === "jupiter" || snap.id === "saturn" ? 7.5 : 5.5;
    ctx.fillStyle = profile(snap.id).color;
    ctx.beginPath();
    ctx.arc(layout.planet.x, layout.planet.y, bodyR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.fillStyle = "#fcfcfc";
    placeName(snap.name, planetAng, planetOrbitR);
  }

  const opposition = snap.daysToOpposition != null;
  const note = !caption
    ? ""
    : opposition
      ? `Opposition in ${Math.round(snap.daysToOpposition ?? 0)} days`
      : snap.daysToMaxElongation != null && snap.maxElongationKind
        ? `Greatest ${snap.maxElongationKind} elongation in ${Math.round(snap.daysToMaxElongation)} days`
        : "";
  if (note) {
    ctx.fillStyle = "#cccca8";
    ctx.font = "12px Segoe UI, Helvetica, sans-serif";
    ctx.fillText(note, w / 2, h - 16);
    ctx.fillStyle = "#8a8a8a";
    ctx.font = "10px Segoe UI, Helvetica, sans-serif";
    ctx.fillText(opposition ? "closest & brightest" : "widest angle from the Sun", w / 2, h - 4);
  }
}

const dialSources = new Map<string, { img: HTMLImageElement; data: ImageData | null }>();

function dialPixels(id: string): ImageData | null {
  let slot = dialSources.get(id);
  if (!slot) {
    const img = new Image();
    img.decoding = "async";
    slot = { img, data: null };
    img.onload = () => {
      const scratch = document.createElement("canvas");
      scratch.width = 1024;
      scratch.height = 512;
      const g = scratch.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      g.drawImage(img, 0, 0, 1024, 512);
      slot!.data = g.getImageData(0, 0, 1024, 512);
    };
    img.src = `/textures/${id}.jpg`;
    dialSources.set(id, slot);
  }
  return slot.data;
}

function sampleMap(data: ImageData, lonDeg: number, latDeg: number): [number, number, number] {
  const u = (((lonDeg % 360) + 360) % 360) / 360;
  const v = (90 - Math.max(-90, Math.min(90, latDeg))) / 180;
  const x = u * (data.width - 1);
  const y = v * (data.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = x - x0;
  const ty = y - y0;
  const at = (px: number, py: number) => {
    const i = (py * data.width + px) * 4;
    return [data.data[i] ?? 0, data.data[i + 1] ?? 0, data.data[i + 2] ?? 0] as [number, number, number];
  };
  const x1 = Math.min(data.width - 1, x0 + 1);
  const y1 = Math.min(data.height - 1, y0 + 1);
  const a = at(x0, y0);
  const b = at(x1, y0);
  const c = at(x0, y1);
  const d = at(x1, y1);
  return [0, 1, 2].map((k) => {
    const top = a[k] * (1 - tx) + b[k] * tx;
    const bot = c[k] * (1 - tx) + d[k] * tx;
    return top * (1 - ty) + bot * ty;
  }) as [number, number, number];
}

let globeCanvas: HTMLCanvasElement | null = null;
let globePixels: ImageData | null = null;

function paintGlobe(
  ctx: CanvasRenderingContext2D,
  r: number,
  snap: PlanetSnapshot,
  pa = poleAngle(snap.north, snap.toEarth),
  sunAngle = snap.sunAngle,
  mapEastRight = false,
): void {
  const subLat = (snap.subLatDeg * Math.PI) / 180;
  const sl = Math.sin(subLat);
  const cl = Math.cos(subLat);
  const phi = (snap.phaseAngleDeg * Math.PI) / 180;
  const sunX = -Math.sin(sunAngle);
  const sunY = -Math.cos(sunAngle);
  const rot = Math.atan2(sunY, sunX);
  const rc = Math.cos(-rot);
  const rs = Math.sin(-rot);
  const pixels = dialPixels(snap.id);
  const size = Math.max(96, Math.min(240, Math.ceil(r * 2.4)));
  if (!globeCanvas) globeCanvas = document.createElement("canvas");
  if (globeCanvas.width !== size || globeCanvas.height !== size) {
    globeCanvas.width = size;
    globeCanvas.height = size;
    globePixels = null;
  }
  const g = globeCanvas.getContext("2d", { willReadFrequently: true });
  if (!g) return;
  if (!globePixels || globePixels.width !== size) globePixels = g.createImageData(size, size);
  const img = globePixels;
  const pole = { e: 0, n: cl, f: sl };
  const front = { e: 0, n: 0, f: 1 };
  const refRaw = {
    e: front.e - pole.e * sl,
    n: front.n - pole.n * sl,
    f: front.f - pole.f * sl,
  };
  const refLen = Math.hypot(refRaw.e, refRaw.n, refRaw.f) || 1;
  const ref = { e: refRaw.e / refLen, n: refRaw.n / refLen, f: refRaw.f / refLen };
  const bit = {
    e: pole.n * ref.f - pole.f * ref.n,
    n: pole.f * ref.e - pole.e * ref.f,
    f: pole.e * ref.n - pole.n * ref.e,
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const right = (x + 0.5) / size * 2 - 1;
      const down = (y + 0.5) / size * 2 - 1;
      if (right * right + down * down > 1) continue;
      const north = -right * Math.sin(pa) - down * Math.cos(pa);
      const east = mapEastRight
        ? right * Math.cos(pa) - down * Math.sin(pa)
        : -right * Math.cos(pa) + down * Math.sin(pa);
      const facing = Math.sqrt(Math.max(0, 1 - north * north - east * east));
      const lat = Math.asin(Math.max(-1, Math.min(1, north * pole.n + facing * pole.f)));
      const along = east * ref.e + north * ref.n + facing * ref.f;
      const across = east * bit.e + north * bit.n + facing * bit.f;
      const lon = snap.subLonDeg + (Math.atan2(across, along) * 180) / Math.PI;
      const base = profile(snap.id).color.replace("#", "");
      let rgb: [number, number, number] = [
        parseInt(base.slice(0, 2), 16),
        parseInt(base.slice(2, 4), 16),
        parseInt(base.slice(4, 6), 16),
      ];
      if (pixels) rgb = sampleMap(pixels, lon, (lat * 180) / Math.PI);
      const xr = (mapEastRight ? -right : right) * rc - down * rs;
      const illum = xr * Math.sin(phi) + facing * Math.cos(phi);
      const shade = terminatorShade(illum, terminatorSoftness(snap.id));
      const o = (y * size + x) * 4;
      img.data[o] = rgb[0] * shade;
      img.data[o + 1] = rgb[1] * shade;
      img.data[o + 2] = rgb[2] * shade;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(globeCanvas, -r, -r, r * 2, r * 2);
  ctx.restore();
}

/** Outer A-ring radius divided by Saturn's equatorial radius. */
export const SATURN_RING_RATIO = SATURN_RING_OUTER_KM / profile("saturn").radiusKm;

export interface CompassMetrics {
  globe: number;
  bezelInner: number;
  bezelOuter: number;
  tickOuter: number;
  poleOuter: number;
}

/**
 * MoonWatch-style dial inside a box of radius `half`.
 * The globe is the same size for every planet, Saturn included.
 * The pole tick reaches just inside `half` so a 240px compass keeps its bezel.
 */
export function compassMetrics(half: number): CompassMetrics {
  const poleOuter = half - 3;
  const tickOuter = poleOuter - 2;
  const bezelOuter = tickOuter - 5;
  const bezelInner = bezelOuter - 11;
  const globe = bezelInner - 5;
  return { globe, bezelInner, bezelOuter, tickOuter, poleOuter };
}

export interface ScreenPoint {
  x: number;
  y: number;
  front: number;
}

/** Screen axes: +x right, +y down, celestial north up, east to the left. */
export function poleScreen(paRad: number, mapEastRight = false): { x: number; y: number } {
  return { x: (mapEastRight ? 1 : -1) * Math.sin(paRad), y: -Math.cos(paRad) };
}

/** Unit screen direction of a projected pole, using the same east convention as the axis line. */
export function projectedPoleMarker(
  north: Vec3,
  toEarth: Vec3,
  up: Vec3,
  mapEastRight = false,
): { x: number; y: number } {
  const projected = projectCelestial(norm(north), skyAxes(up, toEarth), mapEastRight);
  const length = Math.hypot(projected.x, projected.y);
  if (length < 1e-8) return { x: 0, y: -1 };
  return { x: projected.x / length, y: projected.y / length };
}

const CELESTIAL_NORTH: Vec3 = { x: 0, y: 0, z: 1 };

/** Project a planet-frame unit vector into the compass: sky view puts east left; Earth map view puts east right. */
function projectCelestial(
  point: Vec3,
  axes: { east: Vec3; north: Vec3; front: Vec3 },
  mapEastRight = false,
): ScreenPoint {
  const sky = projectSky(point, axes);
  return { x: (mapEastRight ? 1 : -1) * sky.east, y: -sky.north, front: sky.front };
}

/** Same compass projection the globe, axis, and subsolar dot use. */
export function projectCompassPoint(
  point: Vec3,
  toEarth: Vec3,
  up: Vec3,
  mapEastRight = false,
): ScreenPoint {
  return projectCelestial(norm(point), skyAxes(up, toEarth), mapEastRight);
}

/**
 * Equatorial direction toward the sub-Earth point, in the plane of `pole` and `toEarth`.
 * When the pole faces Earth the meridian is undefined, so a fixed fallback axis is used.
 */
function centralMeridianEquator(pole: Vec3, toEarth: Vec3): Vec3 {
  const earth = norm(toEarth);
  let eq = sub(earth, scale(pole, dot(earth, pole)));
  if (lengthOf(eq) < 1e-8) {
    const fallback = Math.abs(pole.z) < 0.9 ? CELESTIAL_NORTH : { x: 1, y: 0, z: 0 };
    eq = sub(fallback, scale(pole, dot(fallback, pole)));
  }
  if (lengthOf(eq) < 1e-8) eq = cross(pole, { x: 0, y: 1, z: 0 });
  return norm(eq);
}

export function diskOverlay(
  north: Vec3,
  toEarth: Vec3,
  toSun: Vec3,
  up: Vec3 = CELESTIAL_NORTH,
  mapEastRight = false,
): {
  pole: { x: number; y: number };
  equator: ScreenPoint[];
  meridian: ScreenPoint[];
  subSolar: ScreenPoint;
} {
  // `up` is screen-up: celestial north by default, or the live View camera-up.
  const axes = skyAxes(up, toEarth);
  const pole = norm(north);
  const earth = norm(toEarth);
  let ref = cross(pole, earth);
  if (lengthOf(ref) < 1e-8) {
    ref = Math.abs(pole.z) < 0.9 ? cross(pole, CELESTIAL_NORTH) : cross(pole, { x: 1, y: 0, z: 0 });
  }
  ref = norm(ref);
  const bit = norm(cross(pole, ref));
  const equator: ScreenPoint[] = [];
  for (let i = 0; i <= 96; i++) {
    const lon = -Math.PI + (i / 96) * Math.PI * 2;
    const p = add(scale(ref, Math.cos(lon)), scale(bit, Math.sin(lon)));
    equator.push(projectCelestial(p, axes, mapEastRight));
  }
  const eq = centralMeridianEquator(pole, earth);
  const meridian: ScreenPoint[] = [];
  for (let i = 0; i <= 96; i++) {
    const lat = -Math.PI / 2 + (i / 96) * Math.PI;
    const p = add(scale(eq, Math.cos(lat)), scale(pole, Math.sin(lat)));
    meridian.push(projectCelestial(p, axes, mapEastRight));
  }
  return {
    pole: projectedPoleMarker(north, toEarth, up, mapEastRight),
    equator,
    meridian,
    subSolar: projectCelestial(norm(toSun), axes, mapEastRight),
  };
}

/** Axis-aligned half extents of Saturn's ring ellipse, in the same units as `rx`. */
export function saturnRingExtents(rx: number, tiltDeg: number, paRad: number): { hx: number; hy: number; ry: number } {
  const opening = Math.abs(Math.sin((tiltDeg * Math.PI) / 180));
  const ry = Math.max(1.25, rx * opening);
  const rot = -paRad;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return {
    ry,
    hx: Math.hypot(rx * c, ry * s),
    hy: Math.hypot(rx * s, ry * c),
  };
}

export interface RingBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Slide the 240px dial so Saturn's rings, at true radial scale when the
 * viewport allows, stay inside `bounds` and the globe stays the full disk.
 */
export function saturnCenter(
  dial: { x: number; y: number; w: number; h: number },
  bounds: RingBounds,
  tiltDeg: number,
  paRad: number,
): { box: { x: number; y: number; w: number; h: number }; rx: number } {
  const half = dial.w / 2;
  const metrics = compassMetrics(half);
  const trueRx = metrics.globe * SATURN_RING_RATIO;
  const place = (rx: number) => {
    const ext = saturnRingExtents(rx, tiltDeg, paRad);
    const minCx = bounds.left + ext.hx + 1;
    const maxCx = bounds.right - ext.hx - 1;
    const minCy = bounds.top + ext.hy + 1;
    const maxCy = bounds.bottom - ext.hy - 1;
    if (minCx > maxCx + 0.5 || minCy > maxCy + 0.5) return null;
    const cx = Math.min(maxCx, Math.max(minCx, dial.x + half));
    const cy = Math.min(maxCy, Math.max(minCy, dial.y + half));
    return { cx, cy, rx };
  };
  let chosen = place(trueRx);
  if (!chosen) {
    let lo = Math.min(trueRx, metrics.bezelOuter + 8);
    let hi = trueRx;
    chosen = place(lo);
    for (let i = 0; i < 18 && chosen; i++) {
      const mid = (lo + hi) / 2;
      const got = place(mid);
      if (got) {
        chosen = got;
        lo = mid;
      } else hi = mid;
    }
  }
  if (!chosen) return { box: { ...dial }, rx: metrics.bezelOuter + 4 };
  return {
    box: { x: chosen.cx - half, y: chosen.cy - half, w: dial.w, h: dial.h },
    rx: chosen.rx,
  };
}

function drawBezel(ctx: CanvasRenderingContext2D, m: CompassMetrics): void {
  ctx.beginPath();
  ctx.arc(0, 0, m.bezelInner, 0, Math.PI * 2);
  ctx.arc(0, 0, m.globe + 0.75, 0, Math.PI * 2, true);
  ctx.fillStyle = "#070b12";
  ctx.fill("evenodd");

  const band = ctx.createLinearGradient(-m.bezelOuter, -m.bezelOuter, m.bezelOuter, m.bezelOuter);
  band.addColorStop(0, "#657a90");
  band.addColorStop(0.45, "#586d84");
  band.addColorStop(1, "#4d6075");
  ctx.beginPath();
  ctx.arc(0, 0, m.bezelOuter, 0, Math.PI * 2);
  ctx.arc(0, 0, m.bezelInner, 0, Math.PI * 2, true);
  ctx.fillStyle = band;
  ctx.fill("evenodd");

  ctx.beginPath();
  ctx.arc(0, 0, m.bezelOuter, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(214, 224, 234, 0.35)";
  ctx.lineWidth = 1;
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 10) {
    const a = (deg * Math.PI) / 180;
    const major = deg % 30 === 0;
    const inner = major ? m.bezelInner - 1 : m.bezelInner + 3;
    const outer = major ? m.bezelOuter + 5.5 : m.bezelOuter + 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * inner, -Math.cos(a) * inner);
    ctx.lineTo(Math.sin(a) * outer, -Math.cos(a) * outer);
    ctx.strokeStyle = major ? "#f7f9fb" : "rgba(176, 190, 204, 0.55)";
    ctx.lineWidth = major ? 1.7 : 0.85;
    ctx.lineCap = "butt";
    ctx.stroke();
  }
}

function clipHalf(ctx: CanvasRenderingContext2D, dirX: number, dirY: number): void {
  const len = Math.hypot(dirX, dirY) || 1;
  const dx = dirX / len;
  const dy = dirY / len;
  const px = -dy;
  const py = dx;
  const R = 8000;
  const slack = 0.75;
  ctx.beginPath();
  ctx.moveTo(px * R - dx * slack, py * R - dy * slack);
  ctx.lineTo(-px * R - dx * slack, -py * R - dy * slack);
  ctx.lineTo(-px * R + dx * R, -py * R + dy * R);
  ctx.lineTo(px * R + dx * R, py * R + dy * R);
  ctx.closePath();
  ctx.clip();
}

function fillSaturnBand(
  ctx: CanvasRenderingContext2D,
  globe: number,
  tiltDeg: number,
  pa: number,
  maxRadius: number,
  half: "back" | "front",
): void {
  const outer = Math.max(globe + 8, Math.min(maxRadius, globe * SATURN_RING_RATIO));
  let inner = Math.max(globe * 1.2, Math.min(outer - 3, globe * 1.28));
  if (inner > outer - 2) inner = Math.max(globe + 1.5, outer - 2);
  const opening = Math.abs(Math.sin((tiltDeg * Math.PI) / 180));
  const ry = (radius: number) => Math.max(0.7, radius * opening);
  const north = poleScreen(pa);
  const front = tiltDeg >= 0 ? { x: -north.x, y: -north.y } : north;
  const dir = half === "front" ? front : { x: -front.x, y: -front.y };
  ctx.save();
  clipHalf(ctx, dir.x, dir.y);
  ctx.rotate(-pa);
  ctx.beginPath();
  ctx.ellipse(0, 0, outer, ry(outer), 0, 0, Math.PI * 2);
  ctx.ellipse(0, 0, inner, ry(inner), 0, 0, Math.PI * 2, true);
  ctx.fillStyle = half === "front" ? "rgba(244, 228, 198, 0.96)" : "rgba(196, 174, 138, 0.72)";
  ctx.fill("evenodd");
  const cassini = (inner + outer) * 0.5;
  if (ry(outer) > 2.2 && outer - inner > 6) {
    ctx.beginPath();
    ctx.ellipse(0, 0, cassini, ry(cassini), 0, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(18, 14, 10, 0.72)";
    ctx.lineWidth = Math.max(0.8, (outer - inner) * 0.08);
    ctx.stroke();
  }
  ctx.restore();
}

function strokeFrontArc(
  ctx: CanvasRenderingContext2D,
  globe: number,
  points: ScreenPoint[],
): void {
  ctx.beginPath();
  let drawing = false;
  for (const p of points) {
    if (p.front <= 0.015) {
      drawing = false;
      continue;
    }
    const x = p.x * globe;
    const y = p.y * globe;
    if (!drawing) {
      ctx.moveTo(x, y);
      drawing = true;
    } else ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function drawDiskGuides(
  ctx: CanvasRenderingContext2D,
  globe: number,
  equator: ScreenPoint[],
  meridian: ScreenPoint[],
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, globe - 0.6, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(126, 200, 242, 0.42)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-globe, 0);
  ctx.lineTo(globe, 0);
  ctx.moveTo(0, -globe);
  ctx.lineTo(0, globe);
  ctx.stroke();

  ctx.strokeStyle = "rgba(139, 211, 248, 0.92)";
  ctx.lineWidth = 1.15;
  strokeFrontArc(ctx, globe, meridian);

  ctx.strokeStyle = "rgba(126, 200, 242, 0.9)";
  ctx.lineWidth = 1.15;
  strokeFrontArc(ctx, globe, equator);
  ctx.restore();
}

/** Geographic longitude and latitude painted at a compass screen point. `y` grows downward. */
export function compassTextureGeographic(
  snap: PlanetSnapshot,
  pa: number,
  mapEastRight: boolean,
  x: number,
  y: number,
): { latDeg: number; lonDeg: number } | null {
  if (x * x + y * y > 1) return null;
  const subLat = (snap.subLatDeg * Math.PI) / 180;
  const sl = Math.sin(subLat);
  const cl = Math.cos(subLat);
  const pole = { e: 0, n: cl, f: sl };
  const refRaw = { e: 0, n: -cl * sl, f: 1 - sl * sl };
  const refLen = Math.hypot(refRaw.e, refRaw.n, refRaw.f) || 1;
  const ref = { e: refRaw.e / refLen, n: refRaw.n / refLen, f: refRaw.f / refLen };
  const bit = {
    e: pole.n * ref.f - pole.f * ref.n,
    n: pole.f * ref.e - pole.e * ref.f,
    f: pole.e * ref.n - pole.n * ref.e,
  };
  const north = -x * Math.sin(pa) - y * Math.cos(pa);
  const east = mapEastRight ? x * Math.cos(pa) - y * Math.sin(pa) : -x * Math.cos(pa) + y * Math.sin(pa);
  const facing = Math.sqrt(Math.max(0, 1 - north * north - east * east));
  const latDeg = (Math.asin(Math.max(-1, Math.min(1, north * pole.n + facing * pole.f))) * 180) / Math.PI;
  const along = east * ref.e + north * ref.n + facing * ref.f;
  const across = east * bit.e + north * bit.n + facing * bit.f;
  const textureLon = snap.subLonDeg + (Math.atan2(across, along) * 180) / Math.PI;
  const geoLon = snap.id === "earth" ? textureLon - 180 : textureLon;
  const lonDeg = ((((geoLon + 180) % 360) + 360) % 360) - 180;
  return { latDeg, lonDeg };
}

function drawSubSolar(ctx: CanvasRenderingContext2D, globe: number, sun: ScreenPoint): void {
  if (sun.front <= 0) return;
  const x = sun.x * globe;
  const y = sun.y * globe;
  ctx.save();
  ctx.strokeStyle = "#f6e57b";
  ctx.fillStyle = "#f6e57b";
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * 4.2, y + Math.sin(a) * 4.2);
    ctx.lineTo(x + Math.cos(a) * 6.4, y + Math.sin(a) * 6.4);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export interface CompassView {
  up: Vec3;
  mirror: boolean;
}

/** Surface direction of the subsolar point used for the compass yellow dot. */
export function compassSubsolarDirection(snap: PlanetSnapshot): Vec3 {
  if (isEarthSnapshot(snap)) return subsolarSurfaceDirection(snap.date);
  return planetSubsolarSurface(snap.id, snap.date, snap.toSun).direction;
}

function paintCompass(
  ctx: CanvasRenderingContext2D,
  snap: PlanetSnapshot,
  cx: number,
  cy: number,
  half: number,
  maxRadius: number,
  view?: CompassView,
): void {
  const framed = isEarthSnapshot(snap) ? earthCompassSnapshot(snap) : snap;
  const mapEastRight = framed.id === "earth";
  const m = compassMetrics(half);
  const up = view?.up ?? CELESTIAL_NORTH;
  const skyPa = screenPoleAngle(framed.north, framed.toEarth, up);
  // Earth texture east is flipped for the map view, but the pole angle stays
  // the projected pole angle so the texture matches the subsolar marker.
  const pa = skyPa;
  const sunAngle = mapEastRight
    ? -screenPoleAngle(framed.toSun, framed.toEarth, up)
    : screenPoleAngle(framed.toSun, framed.toEarth, up);
  const overlay = diskOverlay(
    framed.north,
    framed.toEarth,
    compassSubsolarDirection(framed),
    up,
    false,
  );
  ctx.save();
  ctx.translate(cx, cy);
  const mirrored = !!view?.mirror;
  if (mirrored) ctx.scale(-1, 1);
  drawBezel(ctx, m);
  if (framed.id === "saturn") fillSaturnBand(ctx, m.globe, framed.subLatDeg, pa, maxRadius, "back");
  paintGlobe(ctx, m.globe, framed, pa, sunAngle, mapEastRight);
  if (framed.id === "saturn") fillSaturnBand(ctx, m.globe, framed.subLatDeg, pa, maxRadius, "front");
  drawDiskGuides(ctx, m.globe, overlay.equator, overlay.meridian);
  const north = overlay.pole;
  ctx.strokeStyle = "#a678ff";
  ctx.lineWidth = 3;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(north.x * (m.globe + 1), north.y * (m.globe + 1));
  ctx.lineTo(north.x * (m.bezelOuter + 7), north.y * (m.bezelOuter + 7));
  ctx.stroke();
  ctx.fillStyle = "#7ec8f2";
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  drawSubSolar(ctx, m.globe, overlay.subSolar);
  ctx.restore();
}

function blockerClearance(cx: number, cy: number, rect: DOMRect): number {
  const dx = cx < rect.left ? rect.left - cx : cx > rect.right ? cx - rect.right : 0;
  const dy = cy < rect.top ? rect.top - cy : cy > rect.bottom ? cy - rect.bottom : 0;
  if (dx === 0 && dy === 0) return 0;
  if (dx === 0) return dy;
  if (dy === 0) return dx;
  return Math.hypot(dx, dy);
}

/** How far the canvas may grow past the dial so Saturn's ring tips stay on screen. */
function saturnBleed(host: HTMLElement, snap: PlanetSnapshot, half: number, up: Vec3 = CELESTIAL_NORTH): number {
  const rect = host.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const margin = 8;
  const pa = screenPoleAngle(snap.north, snap.toEarth, up);
  const metrics = compassMetrics(half);
  const want = metrics.globe * SATURN_RING_RATIO;
  // Horizontal room is the screen, which does not scroll sideways.
  // On a scrolling phone the dial can be centered, so vertical room is half
  // the screen rather than wherever the dial happens to sit right now.
  const scrolling = document.documentElement.scrollHeight > window.innerHeight + 24;
  let roomX = Math.min(cx - margin, window.innerWidth - margin - cx);
  let roomY = scrolling
    ? window.innerHeight / 2 - margin
    : Math.min(Math.max(0, cy - margin), Math.max(0, window.innerHeight - margin - cy));
  for (const sel of ["#controls", "#moons-canvas", "#distance", "#event", "#orbit", "#readout", "#tabs"]) {
    const el = document.querySelector(sel);
    if (!(el instanceof HTMLElement) || el === host || host.contains(el)) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const box = el.getBoundingClientRect();
    if (box.width < 2 || box.height < 2) continue;
    const gap = blockerClearance(cx, cy, box) - 4;
    if (box.bottom <= cy) roomY = Math.min(roomY, gap);
    else if (box.top >= cy) roomY = Math.min(roomY, gap);
    if (box.right <= cx) roomX = Math.min(roomX, gap);
    else if (box.left >= cx) roomX = Math.min(roomX, gap);
  }
  let lo = Math.min(want, metrics.bezelOuter + 10);
  let hi = want;
  let rx = lo;
  // The dial canvas is a square of half-size `rx`, so the square itself
  // must stay inside the viewport even when the ring ellipse is flatter.
  const canvasRoom = Math.min(roomX, roomY);
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const ext = saturnRingExtents(mid, snap.subLatDeg, pa);
    if (ext.hx <= roomX - 1 && ext.hy <= roomY - 1 && mid <= canvasRoom - 1) {
      rx = mid;
      lo = mid;
    } else hi = mid;
  }
  return Math.max(0, Math.min(rx, canvasRoom) - half);
}

/**
 * Screen-up on the planet stage, matching Three.js `lookAt`.
 * Mirror does not flip this axis.
 */
export function moonBarScreenUp(snap: PlanetSnapshot, view?: CompassView): Vec3 {
  const front = norm(snap.toEarth);
  const rawUp = view?.up ?? CELESTIAL_NORTH;
  let screenUp = sub(rawUp, scale(front, dot(rawUp, front)));
  if (lengthOf(screenUp) < 1e-8) {
    screenUp = sub(CELESTIAL_NORTH, scale(front, dot(CELESTIAL_NORTH, front)));
  }
  if (lengthOf(screenUp) < 1e-8) screenUp = { x: 1, y: 0, z: 0 };
  return norm(screenUp);
}

/**
 * Screen-right on the planet stage, matching Three.js `lookAt` and the Mirror flip.
 * Positive is the right-hand side of the visible disk.
 */
export function moonBarScreenRight(snap: PlanetSnapshot, view?: CompassView): Vec3 {
  const front = norm(snap.toEarth);
  const screenUp = moonBarScreenUp(snap, view);
  let right = cross(screenUp, front);
  right = lengthOf(right) < 1e-8 ? { x: 1, y: 0, z: 0 } : norm(right);
  return view?.mirror ? scale(right, -1) : right;
}

export type MoonBarAxis = "horizontal" | "vertical";
export type MoonBarEndLabel = "E" | "W" | "N" | "S";

/** Stay in E/W until the moon plane is this far from screen-horizontal. */
export const MOON_BAR_VERTICAL_ENTER_DEG = 50;
/** Return to E/W once the moon plane is this close to screen-horizontal. */
export const MOON_BAR_HORIZONTAL_ENTER_DEG = 40;
/** First-look switch with no previous axis. */
export const MOON_BAR_SWITCH_DEG = 45;

/**
 * Tilt of the planet's equatorial / moon-orbit plane from screen-horizontal,
 * degrees in `[0, 90]`, after View frame, Roll, 180°, and Mirror.
 * A face-on pole (plane nearly circular on screen) counts as horizontal.
 */
export function moonBarPlaneTiltDeg(snap: PlanetSnapshot, view?: CompassView): number {
  const front = norm(snap.toEarth);
  const poleSky = sub(norm(snap.north), scale(front, dot(norm(snap.north), front)));
  if (lengthOf(poleSky) < 1e-8) return 0;
  const pole = norm(poleSky);
  const poleX = dot(pole, moonBarScreenRight(snap, view));
  const poleY = dot(pole, moonBarScreenUp(snap, view));
  let deg = (Math.abs(Math.atan2(poleX, poleY)) * 180) / Math.PI;
  if (deg > 90) deg = 180 - deg;
  return deg;
}

/**
 * Choose E/W (`horizontal`) or N/S (`vertical`) projection.
 * With no previous axis, switch at 45°. After that, enter vertical at 50°
 * and return to horizontal at 40° so Roll and time scrubbing do not flicker.
 */
export function moonBarAxisForTilt(tiltDeg: number, previous?: MoonBarAxis | null): MoonBarAxis {
  if (!Number.isFinite(tiltDeg)) return previous ?? "horizontal";
  if (previous === "vertical") {
    return tiltDeg <= MOON_BAR_HORIZONTAL_ENTER_DEG ? "horizontal" : "vertical";
  }
  if (previous === "horizontal") {
    return tiltDeg >= MOON_BAR_VERTICAL_ENTER_DEG ? "vertical" : "horizontal";
  }
  return tiltDeg > MOON_BAR_SWITCH_DEG ? "vertical" : "horizontal";
}

export interface MoonBarLayout {
  axis: MoonBarAxis;
  leftLabel: MoonBarEndLabel;
  rightLabel: MoonBarEndLabel;
  /** Sky-plane radius used to scale the strip, AU. */
  maxAu: number;
  moons: { name: string; screenAu: number }[];
}

/**
 * Left-to-right moon-strip layout for the active View.
 * Horizontal: `screenAu` follows screen-right, labels E/W.
 * Vertical: `screenAu` follows screen-down so screen-top maps to the left end,
 * labels N/S for celestial north/south as they appear on screen.
 */
export function moonBarLayout(
  snap: PlanetSnapshot,
  view?: CompassView,
  previousAxis?: MoonBarAxis | null,
): MoonBarLayout {
  const axis = moonBarAxisForTilt(moonBarPlaneTiltDeg(snap, view), previousAxis);
  const radiusAu = profile(snap.id).radiusKm / AU_KM;
  const maxAu = Math.max(...snap.moons.map((m) => Math.hypot(m.eastAu, m.northAu)), radiusAu * 2);
  if (axis === "vertical") {
    const up = moonBarScreenUp(snap, view);
    const north = skyAxes(CELESTIAL_NORTH, snap.toEarth).north;
    const northOnTop = dot(north, up) >= 0;
    return {
      axis,
      leftLabel: northOnTop ? "N" : "S",
      rightLabel: northOnTop ? "S" : "N",
      maxAu,
      moons: snap.moons.map((m) => ({ name: m.name, screenAu: -dot(m.position, up) })),
    };
  }
  const right = moonBarScreenRight(snap, view);
  const east = skyAxes(snap.north, snap.toEarth).east;
  const eastOnLeft = dot(east, right) <= 0;
  return {
    axis,
    leftLabel: eastOnLeft ? "E" : "W",
    rightLabel: eastOnLeft ? "W" : "E",
    maxAu,
    moons: snap.moons.map((m) => ({ name: m.name, screenAu: dot(m.position, right) })),
  };
}

let moonBarMemory: { id: string; axis: MoonBarAxis } | null = null;

/** East-west or north-south moon strip. Positions stay in sub-pixel canvas space so playback glides. */
function paintMoonBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  snap: PlanetSnapshot,
  view?: CompassView,
): void {
  if (snap.moons.length === 0 || w < 2 || h < 2) return;
  const y = Math.max(12, Math.min(16, h * 0.24));
  const left = 16;
  const right = w - 16;
  const mid = (left + right) / 2;
  const half = Math.max(8, (right - left) / 2 - 8);
  const previous = moonBarMemory?.id === snap.id ? moonBarMemory.axis : null;
  const layout = moonBarLayout(snap, view, previous);
  moonBarMemory = { id: snap.id, axis: layout.axis };
  const byName = new Map(layout.moons.map((row) => [row.name, row.screenAu]));
  ctx.strokeStyle = "rgba(204,204,168,0.55)";
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(right, y);
  ctx.stroke();
  ctx.fillStyle = profile(snap.id).color;
  ctx.beginPath();
  ctx.arc(mid, y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#787878";
  ctx.font = "10px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(layout.leftLabel, left, y - 8);
  ctx.fillText(layout.rightLabel, right, y - 8);
  ctx.font = "10px Segoe UI, Helvetica, sans-serif";
  const placed = snap.moons
    .map((m) => ({
      m,
      x: mid + ((byName.get(m.name) ?? 0) / layout.maxAu) * half,
      w: ctx.measureText(m.name).width + 10,
    }))
    .sort((a, b) => a.x - b.x);
  const used: { x: number; level: number; w: number }[] = [];
  for (const { m, x, w: labelW } of placed) {
    let level = 0;
    while (used.some((slot) => slot.level === level && Math.abs(slot.x - x) < (slot.w + labelW) / 2)) level += 1;
    if (level > 3) level = 3;
    used.push({ x, level, w: labelW });
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(x, y, m.name === "Titan" || m.name === "Ganymede" ? 4.2 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (m.onDisk || m.shadowOnDisk) {
      ctx.strokeStyle = "#fce4b4";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.fillStyle = "#fcfcfc";
    ctx.font = "10px Segoe UI, Helvetica, sans-serif";
    const step = h < 80 ? 13 : 16;
    const labelY = Math.min(h - 2, y + 13 + level * step);
    ctx.fillText(m.name, x, labelY);
  }
}

export function drawMoonBar(canvas: HTMLCanvasElement, snap: PlanetSnapshot, view?: CompassView): void {
  const ctx = resize(canvas);
  if (!ctx) return;
  paintMoonBar(ctx, canvas.clientWidth, canvas.clientHeight, snap, view);
}

/**
 * `compass` fills the canvas with the dial, anchored by its box.
 * `stacked` keeps the moon strip inside the canvas for the narrow layout.
 */
export function drawDial(
  canvas: HTMLCanvasElement,
  snap: PlanetSnapshot,
  mode: "compass" | "stacked" = "compass",
  view?: CompassView,
): void {
  const host = canvas.parentElement;
  if (!host || host.clientWidth < 2 || host.clientHeight < 2) return;
  if (mode !== "compass") {
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.left = "0";
    canvas.style.top = "0";
    canvas.style.transform = "none";
    const ctx = resize(canvas);
    if (!ctx) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const moons = snap.moons.length > 0;
    const top = moons ? 64 : 4;
    const half = Math.max(36, Math.min(w, (h - top) / 2) - 2);
    const maxRadius = Math.min(w / 2 - 2, h - (top + half) - 2, top + half - (moons ? 58 : 2));
    paintCompass(ctx, snap, w / 2, top + half, half, Math.max(half, maxRadius), view);
    if (moons) paintMoonBar(ctx, w, 56, snap, view);
    return;
  }
  const side = Math.min(host.clientWidth, host.clientHeight);
  const half = side / 2;
  const bleed = snap.id === "saturn" ? saturnBleed(host, snap, half, view?.up) : 0;
  const size = side + bleed * 2;
  const next = `${size}px`;
  if (canvas.style.width !== next || canvas.style.height !== next) {
    canvas.style.width = next;
    canvas.style.height = next;
  }
  const ctx = resize(canvas);
  if (!ctx) return;
  paintCompass(ctx, snap, size / 2, size / 2, half, size / 2 - 1.5, view);
}

/** End labels stay inside the track so the Earth marker and the right edge do not cover them. */
export function distanceTickAlign(fraction: number): "start" | "mid" | "end" {
  if (fraction <= 0) return "start";
  if (fraction >= 1) return "end";
  return "mid";
}

/** Percent of this planet's farthest Earth distance, rounded and clamped to 0–100. */
export function maxDistancePct(distanceAu: number, maxAu: number): number {
  if (!(maxAu > 0) || !Number.isFinite(distanceAu) || !Number.isFinite(maxAu)) return 0;
  return Math.min(100, Math.max(0, Math.round((distanceAu / maxAu) * 100)));
}

export function distanceCaption(distanceAu: number, distanceKm: number, maxAu: number): string {
  const million = distanceKm / 1e6;
  const km = `${million >= 100 ? million.toFixed(0) : million.toFixed(1)} million km`;
  return `${distanceAu.toFixed(2)} AU · ${km} · ${maxDistancePct(distanceAu, maxAu)}% of max distance`;
}

export function earthDistanceCaption(snap: PlanetSnapshot): string {
  if (!isEarthSnapshot(snap)) return distanceCaption(snap.distanceAu, snap.distanceKm, snap.maxAu);
  const live = snap.earth;
  const million = live.sunDistanceKm / 1e6;
  const km = `${million.toFixed(1)} million km`;
  return `${live.sunDistanceAu.toFixed(3)} AU · ${km} · ${maxDistancePct(live.sunDistanceAu, snap.maxAu)}% of max distance`;
}

export function updateDistance(snap: PlanetSnapshot): void {
  const ticks = document.getElementById("dist-ticks");
  const marker = document.getElementById("dist-planet") as HTMLCanvasElement | null;
  const caption = document.getElementById("dist-caption");
  const root = document.getElementById("distance");
  if (!ticks || !marker || !caption || !root) return;
  const earth = isEarthSnapshot(snap);
  const distanceAu = earth ? snap.earth.sunDistanceAu : snap.distanceAu;
  const distanceKm = earth ? snap.earth.sunDistanceKm : snap.distanceKm;
  const span = snap.maxAu - snap.minAu || 1;
  const t = Math.min(1, Math.max(0, (distanceAu - snap.minAu) / span));
  marker.style.left = `${t * 100}%`;
  caption.textContent = earth ? earthDistanceCaption(snap) : distanceCaption(distanceAu, distanceKm, snap.maxAu);
  root.setAttribute(
    "aria-label",
    earth
      ? `Earth to Sun, ${distanceAu.toFixed(3)} astronomical units, ${maxDistancePct(distanceAu, snap.maxAu)}% of max distance, between ${snap.minAu} and ${snap.maxAu}`
      : `Earth to ${snap.name}, ${distanceAu.toFixed(2)} astronomical units, ${maxDistancePct(distanceAu, snap.maxAu)}% of max distance, between ${snap.minAu} and ${snap.maxAu}`,
  );
  const key = `${snap.id}:${snap.minAu}:${snap.maxAu}`;
  if (ticks.dataset.key !== key) {
    ticks.dataset.key = key;
    const marks = [0, 0.5, 1];
    ticks.innerHTML = marks
      .map((f) => {
        const au = snap.minAu + (snap.maxAu - snap.minAu) * f;
        const label = earth ? au.toFixed(3) : au.toFixed(1);
        return `<div class="tick ${distanceTickAlign(f)}" style="left:${f * 100}%"><span>${label}</span></div>`;
      })
      .join("");
  }
  const saturn = snap.id === "saturn";
  const css = saturn ? 36 : 18;
  marker.style.width = `${css}px`;
  marker.style.height = `${css}px`;
  marker.style.bottom = `${9 - css / 2}px`;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const px = Math.max(18, Math.round(css * dpr));
  if (marker.width !== px || marker.height !== px) {
    marker.width = px;
    marker.height = px;
  }
  const ctx = marker.getContext("2d");
  if (ctx) drawPlanetIcon(ctx, px, snap);
}
