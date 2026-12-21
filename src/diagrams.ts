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

function poleAngle(north: Vec3, toEarth: Vec3): number {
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

export function drawOrbit(canvas: HTMLCanvasElement, snap: PlanetSnapshot, loc: Location): void {
  const ctx = resize(canvas);
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const earth = helioXY(Body.Earth, snap.date);
  const body = profile(snap.id).body;
  const planet = helioXY(body, snap.date);
  const maxR = Math.max(Math.hypot(earth.x, earth.y), Math.hypot(planet.x, planet.y), 0.4) * 1.28;
  const s = (Math.min(w, h) * 0.36) / maxR;
  const cx = w * 0.5;
  const cy = h * 0.46;
  const map = (x: number, y: number): [number, number] => [cx + x * s, cy - y * s];

  ctx.strokeStyle = "rgba(204, 204, 168, 0.35)";
  ctx.lineWidth = 1;
  for (const orbit of [earth, planet]) {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.hypot(orbit.x, orbit.y) * s, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#f8f090";
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "11px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Sun", cx, cy + 16);

  const [ex, ey] = map(earth.x, earth.y);
  const sunAng = Math.atan2(-(0 - earth.y), 0 - earth.x);
  ctx.save();
  ctx.translate(ex, ey);
  ctx.fillStyle = "#14243c";
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7eb6ea";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 8, sunAng - Math.PI / 2, sunAng + Math.PI / 2);
  ctx.closePath();
  ctx.fill();
  const observer = makeObserver(loc);
  const sunEq = Equator(Body.Sun, snap.date, observer, true, true);
  const lst = SiderealTime(snap.date) + loc.lon / 15;
  let ha = lst - sunEq.ra;
  ha = ((ha % 24) + 24) % 24;
  const marker = sunAng + (ha / 24) * Math.PI * 2;
  ctx.fillStyle = "#fce4b4";
  ctx.beginPath();
  ctx.arc(Math.cos(marker) * 8, Math.sin(marker) * 8, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#9a9a9a";
  ctx.fillText("Earth", ex, ey + 18);

  const [px, py] = map(planet.x, planet.y);
  ctx.fillStyle = profile(snap.id).color;
  ctx.beginPath();
  ctx.arc(px, py, snap.id === "jupiter" || snap.id === "saturn" ? 6 : 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.45)";
  ctx.stroke();
  ctx.fillStyle = "#fcfcfc";
  ctx.fillText(snap.name, px, py - 12);

  ctx.fillStyle = "#cccca8";
  ctx.font = "12px Segoe UI, Helvetica, sans-serif";
  const note =
    snap.daysToOpposition != null
      ? `Opposition in ${Math.round(snap.daysToOpposition)} days`
      : snap.daysToMaxElongation != null && snap.maxElongationKind
        ? `Greatest ${snap.maxElongationKind} elongation in ${Math.round(snap.daysToMaxElongation)} days`
        : "";
  if (note) ctx.fillText(note, w / 2, h - 10);
}

function paintDisk(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  snap: PlanetSnapshot,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (snap.id === "saturn") {
    const rx = r * 2.05;
    const ry = Math.max(1.2, rx * Math.abs(Math.sin((snap.subLatDeg * Math.PI) / 180)));
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.strokeStyle = "rgba(236,214,170,0.8)";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = profile(snap.id).color;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  const dx = -Math.sin(snap.sunAngle);
  const dy = -Math.cos(snap.sunAngle);
  ctx.rotate(Math.atan2(dy, dx));
  const fraction = snap.phaseFraction;
  if (fraction < 0.985) {
    ctx.fillStyle = "rgba(0,0,0,0.82)";
    ctx.fillRect(-r - 2, -r - 2, r * 2 + 4, r * 2 + 4);
    ctx.globalCompositeOperation = "destination-out";
    const k = Math.max(0.02, Math.abs(fraction * 2 - 1));
    ctx.beginPath();
    if (fraction >= 0.5) {
      ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
      ctx.ellipse(0, 0, k * r, r, 0, Math.PI / 2, -Math.PI / 2, false);
    } else {
      ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
      ctx.ellipse(0, 0, k * r, r, 0, Math.PI / 2, -Math.PI / 2, true);
    }
    ctx.fill();
  }
  ctx.restore();
  const pa = poleAngle(snap.north, snap.toEarth);
  ctx.strokeStyle = "#fce4b4";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-Math.sin(pa) * r, -Math.cos(pa) * r);
  ctx.stroke();
  ctx.fillStyle = "#fce4b4";
  ctx.font = "11px Segoe UI, Helvetica, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("N", -Math.sin(pa) * (r + 10), -Math.cos(pa) * (r + 10) + 4);
  if (snap.id === "saturn") {
    const rx = r * 2.05;
    const ry = Math.max(1.2, rx * Math.abs(Math.sin((snap.subLatDeg * Math.PI) / 180)));
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
    ctx.strokeStyle = "rgba(236,214,170,0.9)";
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDial(canvas: HTMLCanvasElement, snap: PlanetSnapshot): void {
  const ctx = resize(canvas);
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const moons = snap.moons.length > 0;
  const strip = moons ? 86 : 28;
  const r = Math.min(moons ? w * 0.16 : Math.min(w, h) * 0.28, (h - strip) * 0.42);
  const cx = moons ? Math.max(r + 36, w * 0.22) : w / 2;
  const cy = (h - strip) / 2 + 6;
  paintDisk(ctx, cx, cy, r, snap);
  ctx.fillStyle = "#9a9a9a";
  ctx.font = "11px ui-monospace, Menlo, Consolas, monospace";
  ctx.textAlign = "left";
  const paDeg = (poleAngle(snap.north, snap.toEarth) * 180) / Math.PI;
  ctx.fillText(`Pole ${paDeg.toFixed(0)}°`, 8, 14);
  ctx.fillText(`${Math.round(snap.illuminationPct)}% lit`, 8, 28);
  ctx.fillText(`Phase ${snap.phaseAngleDeg.toFixed(0)}°`, 8, 42);

  if (!moons) return;
  const y = h - 46;
  const left = 18;
  const right = w - 18;
  const mid = (left + right) / 2;
  const half = (right - left) / 2 - 8;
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
  ctx.fillText("E", left, y + 16);
  ctx.fillText("W", right, y + 16);
  const placed = snap.moons
    .map((m) => ({ m, x: mid - (m.eastAu / maxAu) * half }))
    .sort((a, b) => a.x - b.x);
  const used: { x: number; level: number }[] = [];
  for (const { m, x } of placed) {
    let level = 0;
    while (used.some((slot) => slot.level === level && Math.abs(slot.x - x) < 62)) level += 1;
    used.push({ x, level });
    ctx.fillStyle = m.color;
    ctx.beginPath();
    ctx.arc(x, y, m.name === "Titan" || m.name === "Ganymede" ? 4.2 : 3.2, 0, Math.PI * 2);
    ctx.fill();
    if (m.onDisk || m.shadowOnDisk) {
      ctx.strokeStyle = "#fce4b4";
      ctx.stroke();
    }
    ctx.fillStyle = "#fcfcfc";
    ctx.font = "10px Segoe UI, Helvetica, sans-serif";
    ctx.fillText(m.name, x, y - 10 - level * 12);
  }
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
        return `<div class="tick" style="left:${f * 100}%"><span>${au.toFixed(1)}</span></div>`;
      })
      .join("");
  }
  const ctx = marker.getContext("2d");
  if (ctx) drawPlanetIcon(ctx, marker.width, snap);
}
