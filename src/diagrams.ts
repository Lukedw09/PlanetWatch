import { Body, EclipticLongitude, Equator, HelioDistance, SiderealTime } from "astronomy-engine";
import {
  AU_KM,
  SATURN_RING_OUTER_KM,
  add,
  cross,
  dot,
  lengthOf,
  makeObserver,
  norm,
  profile,
  projectSky,
  scale,
  skyAxes,
  sub,
  type Location,
  type PlanetSnapshot,
  type Vec3,
} from "./ephemeris";
import { drawPlanetIcon } from "./icons";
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

function helioXY(body: Body, date: Date): { x: number; y: number } {
  const lon = (EclipticLongitude(body, date) * Math.PI) / 180;
  const dist = HelioDistance(body, date);
  return { x: dist * Math.cos(lon), y: dist * Math.sin(lon) };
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
  opts?: { caption?: boolean },
): void {
  const ctx = resize(canvas);
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const earth = helioXY(Body.Earth, snap.date);
  const body = profile(snap.id).body;
  const planet = helioXY(body, snap.date);
  const earthAu = Math.hypot(earth.x, earth.y);
  const planetAu = Math.hypot(planet.x, planet.y);
  const radii = diagramOrbitRadii(profile(snap.id).kind, earthAu, planetAu);
  const earthAng = Math.atan2(earth.y, earth.x);
  const planetAng = Math.atan2(planet.y, planet.x);
  const caption = opts?.caption ?? false;
  const captionH = caption ? 34 : 0;
  const fit = Math.max(radii.earth, radii.planet) || 1;
  // Medium desktop map: about 180px across, centered, and never larger than the slot.
  const span = Math.max(64, Math.min(w - 12, h - captionH - 8) - 44);
  const diameter = Math.min(180, span);
  const s = diameter / 2 / fit;
  const cx = w * 0.5;
  const cy = captionH + (h - captionH) * 0.5;
  const at = (angle: number, radius: number): [number, number] => [
    cx + Math.cos(angle) * radius * s,
    cy - Math.sin(angle) * radius * s,
  ];

  ctx.strokeStyle = "rgba(204, 204, 168, 0.55)";
  ctx.lineWidth = 1.35;
  for (const radius of [radii.earth, radii.planet]) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#f8f090";
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d8d8c8";
  ctx.font = "13px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Sun", cx + 12, cy - 14);

  const [ex, ey] = at(earthAng, radii.earth);
  const sunAng = earthAng + Math.PI;
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(-sunAng);
  ctx.fillStyle = "#14243c";
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7eb6ea";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 10, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  const observer = makeObserver(loc);
  const sunEq = Equator(Body.Sun, snap.date, observer, true, true);
  const lst = SiderealTime(snap.date) + loc.lon / 15;
  let ha = lst - sunEq.ra;
  ha = ((ha % 24) + 24) % 24;
  const marker = (ha / 24) * Math.PI * 2;
  ctx.fillStyle = "#fce4b4";
  ctx.beginPath();
  ctx.arc(Math.cos(marker) * 10, Math.sin(marker) * 10, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.font = "13px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const placeName = (text: string, angle: number, orbitRadius: number): void => {
    const nudge = 18 / s;
    const width = ctx.measureText(text).width;
    let [x, y] = at(angle, orbitRadius + nudge);
    const clipped =
      x - width / 2 < 4 || x + width / 2 > w - 4 || y < 10 || y > h - captionH - 6;
    if (clipped) [x, y] = at(angle, Math.max(0, orbitRadius - nudge));
    ctx.fillText(text, x, y);
  };
  ctx.fillStyle = "#e4e4e4";
  placeName("Earth", earthAng, radii.earth);

  const [px, py] = at(planetAng, radii.planet);
  const bodyR = snap.id === "jupiter" || snap.id === "saturn" ? 7.5 : 5.5;
  ctx.fillStyle = profile(snap.id).color;
  ctx.beginPath();
  ctx.arc(px, py, bodyR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.7)";
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.fillStyle = "#fcfcfc";
  placeName(snap.name, planetAng, radii.planet);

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

function paintGlobe(ctx: CanvasRenderingContext2D, r: number, snap: PlanetSnapshot): void {
  const pa = poleAngle(snap.north, snap.toEarth);
  const subLat = (snap.subLatDeg * Math.PI) / 180;
  const sl = Math.sin(subLat);
  const cl = Math.cos(subLat);
  const phi = (snap.phaseAngleDeg * Math.PI) / 180;
  const sunX = -Math.sin(snap.sunAngle);
  const sunY = -Math.cos(snap.sunAngle);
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
      const east = -right * Math.cos(pa) + down * Math.sin(pa);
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
      const xr = right * rc - down * rs;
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
export function poleScreen(paRad: number): { x: number; y: number } {
  return { x: -Math.sin(paRad), y: -Math.cos(paRad) };
}

const CELESTIAL_NORTH: Vec3 = { x: 0, y: 0, z: 1 };

/** Project a planet-frame unit vector into the celestial compass: east left, north up. */
function projectCelestial(point: Vec3, axes: { east: Vec3; north: Vec3; front: Vec3 }): ScreenPoint {
  const sky = projectSky(point, axes);
  return { x: -sky.east, y: -sky.north, front: sky.front };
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

export function diskOverlay(north: Vec3, toEarth: Vec3, toSun: Vec3): {
  pole: { x: number; y: number };
  equator: ScreenPoint[];
  meridian: ScreenPoint[];
  subSolar: ScreenPoint;
} {
  // Celestial north, not the planet pole: screen-up stays aligned with the compass crosshair.
  const axes = skyAxes(CELESTIAL_NORTH, toEarth);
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
    equator.push(projectCelestial(p, axes));
  }
  const eq = centralMeridianEquator(pole, earth);
  const meridian: ScreenPoint[] = [];
  for (let i = 0; i <= 96; i++) {
    const lat = -Math.PI / 2 + (i / 96) * Math.PI;
    const p = add(scale(eq, Math.cos(lat)), scale(pole, Math.sin(lat)));
    meridian.push(projectCelestial(p, axes));
  }
  return {
    pole: poleScreen(poleAngle(north, toEarth)),
    equator,
    meridian,
    subSolar: projectCelestial(norm(toSun), axes),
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

function drawSubSolar(ctx: CanvasRenderingContext2D, globe: number, sun: ScreenPoint): void {
  let x = sun.x * globe;
  let y = sun.y * globe;
  let alpha = 1;
  if (sun.front <= 0.04) {
    const h = Math.hypot(sun.x, sun.y) || 1;
    x = (sun.x / h) * (globe - 3.2);
    y = (sun.y / h) * (globe - 3.2);
    alpha = 0.38;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "#f6e57b";
  ctx.beginPath();
  ctx.arc(x, y, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function paintCompass(
  ctx: CanvasRenderingContext2D,
  snap: PlanetSnapshot,
  cx: number,
  cy: number,
  half: number,
  maxRadius: number,
): void {
  const m = compassMetrics(half);
  const pa = poleAngle(snap.north, snap.toEarth);
  const overlay = diskOverlay(snap.north, snap.toEarth, snap.toSun);
  ctx.save();
  ctx.translate(cx, cy);
  drawBezel(ctx, m);
  if (snap.id === "saturn") fillSaturnBand(ctx, m.globe, snap.subLatDeg, pa, maxRadius, "back");
  paintGlobe(ctx, m.globe, snap);
  if (snap.id === "saturn") fillSaturnBand(ctx, m.globe, snap.subLatDeg, pa, maxRadius, "front");
  drawDiskGuides(ctx, m.globe, overlay.equator, overlay.meridian);
  const north = poleScreen(pa);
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
function saturnBleed(host: HTMLElement, snap: PlanetSnapshot, half: number): number {
  const rect = host.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const margin = 8;
  const pa = poleAngle(snap.north, snap.toEarth);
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

/** East-west moon strip. Positions stay in sub-pixel canvas space so playback glides. */
function paintMoonBar(ctx: CanvasRenderingContext2D, w: number, h: number, snap: PlanetSnapshot): void {
  if (snap.moons.length === 0 || w < 2 || h < 2) return;
  const y = Math.max(12, Math.min(16, h * 0.24));
  const left = 16;
  const right = w - 16;
  const mid = (left + right) / 2;
  const half = Math.max(8, (right - left) / 2 - 8);
  const radiusAu = profile(snap.id).radiusKm / AU_KM;
  const maxAu = Math.max(...snap.moons.map((m) => Math.abs(m.eastAu)), radiusAu * 2);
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
  ctx.fillText("E", left, y - 8);
  ctx.fillText("W", right, y - 8);
  ctx.font = "10px Segoe UI, Helvetica, sans-serif";
  const placed = snap.moons
    .map((m) => ({ m, x: mid - (m.eastAu / maxAu) * half, w: ctx.measureText(m.name).width + 10 }))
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

export function drawMoonBar(canvas: HTMLCanvasElement, snap: PlanetSnapshot): void {
  const ctx = resize(canvas);
  if (!ctx) return;
  paintMoonBar(ctx, canvas.clientWidth, canvas.clientHeight, snap);
}

/**
 * `compass` fills the canvas with the dial, anchored by its box.
 * `stacked` keeps the moon strip inside the canvas for the narrow layout.
 */
export function drawDial(canvas: HTMLCanvasElement, snap: PlanetSnapshot, mode: "compass" | "stacked" = "compass"): void {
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
    paintCompass(ctx, snap, w / 2, top + half, half, Math.max(half, maxRadius));
    if (moons) paintMoonBar(ctx, w, 56, snap);
    return;
  }
  const side = Math.min(host.clientWidth, host.clientHeight);
  const half = side / 2;
  const bleed = snap.id === "saturn" ? saturnBleed(host, snap, half) : 0;
  const size = side + bleed * 2;
  const next = `${size}px`;
  if (canvas.style.width !== next || canvas.style.height !== next) {
    canvas.style.width = next;
    canvas.style.height = next;
  }
  const ctx = resize(canvas);
  if (!ctx) return;
  paintCompass(ctx, snap, size / 2, size / 2, half, size / 2 - 1.5);
}

/** End labels stay inside the track so the Earth marker and the right edge do not cover them. */
export function distanceTickAlign(fraction: number): "start" | "mid" | "end" {
  if (fraction <= 0) return "start";
  if (fraction >= 1) return "end";
  return "mid";
}

export function updateDistance(snap: PlanetSnapshot): void {
  const ticks = document.getElementById("dist-ticks");
  const marker = document.getElementById("dist-planet") as HTMLCanvasElement | null;
  const caption = document.getElementById("dist-caption");
  const root = document.getElementById("distance");
  if (!ticks || !marker || !caption || !root) return;
  const span = snap.maxAu - snap.minAu || 1;
  const t = Math.min(1, Math.max(0, (snap.distanceAu - snap.minAu) / span));
  marker.style.left = `${t * 100}%`;
  const million = snap.distanceKm / 1e6;
  caption.textContent = `${snap.distanceAu.toFixed(2)} AU · ${million >= 100 ? million.toFixed(0) : million.toFixed(1)} million km`;
  root.setAttribute(
    "aria-label",
    `Earth to ${snap.name}, ${snap.distanceAu.toFixed(2)} astronomical units, between ${snap.minAu} and ${snap.maxAu}`,
  );
  const key = `${snap.id}:${snap.minAu}:${snap.maxAu}`;
  if (ticks.dataset.key !== key) {
    ticks.dataset.key = key;
    const marks = [0, 0.5, 1];
    ticks.innerHTML = marks
      .map((f) => {
        const au = snap.minAu + (snap.maxAu - snap.minAu) * f;
        return `<div class="tick ${distanceTickAlign(f)}" style="left:${f * 100}%"><span>${au.toFixed(1)}</span></div>`;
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
