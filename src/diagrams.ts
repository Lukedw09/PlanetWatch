import { Body, EclipticLongitude, Equator, HelioDistance, SiderealTime } from "astronomy-engine";
import {
  AU_KM,
  cross,
  dot,
  lengthOf,
  makeObserver,
  norm,
  profile,
  scale,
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

function strokeSaturnRings(ctx: CanvasRenderingContext2D, r: number, tiltDeg: number, half: "back" | "front"): void {
  const rx = r * 2.12;
  const ry = Math.max(1.2, rx * Math.abs(Math.sin((tiltDeg * Math.PI) / 180)));
  ctx.beginPath();
  if (half === "back") ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
  else ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
  ctx.strokeStyle = "rgba(236, 214, 176, 0.95)";
  ctx.lineWidth = Math.max(3, r * 0.2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(12, 10, 8, 0.9)";
  ctx.lineWidth = Math.max(1.1, r * 0.045);
  ctx.stroke();
}

function drawTickRing(ctx: CanvasRenderingContext2D, radius: number): void {
  ctx.save();
  ctx.strokeStyle = "rgba(204, 204, 168, 0.7)";
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "9px ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.stroke();
  for (let deg = 0; deg < 360; deg += 10) {
    const a = ((deg - 90) * Math.PI) / 180;
    const major = deg % 30 === 0;
    const inner = radius + (major ? 0 : 3);
    const outer = radius + (major ? 8 : 5);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
    ctx.lineWidth = major ? 1.3 : 0.7;
    ctx.stroke();
    if (major) {
      const labelR = radius + 16;
      ctx.fillText(String(deg), Math.cos(a) * labelR, Math.sin(a) * labelR);
    }
  }
  ctx.restore();
}

function compassFit(limit: number, saturn: boolean): { r: number; tick: number } {
  const labelPad = 28;
  if (saturn) {
    // Keep the ring stroke inside the degree circle, with room for the labels.
    const r = Math.max(12, (limit - labelPad) / 2.45);
    const ringReach = r * 2.12 + Math.max(3, r * 0.2) / 2;
    return { r, tick: ringReach + 6 };
  }
  const r = Math.max(18, limit - labelPad);
  return { r, tick: r + 3 };
}

function paintCompass(ctx: CanvasRenderingContext2D, snap: PlanetSnapshot, cx: number, cy: number, limit: number): void {
  const saturn = snap.id === "saturn";
  const { r, tick } = compassFit(limit, saturn);
  const pa = poleAngle(snap.north, snap.toEarth);
  ctx.save();
  ctx.translate(cx, cy);
  drawTickRing(ctx, tick);
  if (saturn) strokeSaturnRings(ctx, r, snap.subLatDeg, "back");
  paintGlobe(ctx, r, snap);
  if (saturn) strokeSaturnRings(ctx, r, snap.subLatDeg, "front");
  ctx.strokeStyle = "#fce4b4";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-Math.sin(pa) * r, -Math.cos(pa) * r);
  ctx.stroke();
  ctx.fillStyle = "#fce4b4";
  ctx.font = "11px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", -Math.sin(pa) * (r + 12), -Math.cos(pa) * (r + 12));
  ctx.restore();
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
  const ctx = resize(canvas);
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (mode === "compass") {
    paintCompass(ctx, snap, w / 2, h / 2, Math.min(w, h) / 2 - 1);
    return;
  }
  const moons = snap.moons.length > 0;
  const top = moons ? 64 : 4;
  const limit = Math.max(36, Math.min(w, (h - top) / 2) - 2);
  paintCompass(ctx, snap, w / 2, top + limit, limit);
  if (moons) paintMoonBar(ctx, w, 56, snap);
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
  const ctx = marker.getContext("2d");
  if (ctx) drawPlanetIcon(ctx, marker.width, snap);
}
