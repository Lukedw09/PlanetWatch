import type { PlanetId, QuickLook } from "./ephemeris";
import { lambertMu, phaseAngleFromFraction, terminatorShade, terminatorSoftness } from "./shade";

const BODY: Record<PlanetId, string> = {
  mercury: "#b7b4ae",
  venus: "#f0d7ae",
  mars: "#c4633a",
  jupiter: "#e2c09a",
  saturn: "#ecd3a4",
  uranus: "#c5ece8",
  neptune: "#3d6fbf",
};

function bands(ctx: CanvasRenderingContext2D, id: PlanetId, r: number): void {
  if (id === "jupiter") {
    const stripes: [number, string][] = [
      [-0.72, "#8a6248"],
      [-0.38, "#f0d8b4"],
      [-0.12, "#a56b46"],
      [0.16, "#f4e2c4"],
      [0.42, "#c49264"],
      [0.7, "#8d684c"],
    ];
    ctx.fillStyle = "#e6c8a4";
    ctx.fillRect(-r, -r, r * 2, r * 2);
    for (const [y, color] of stripes) {
      ctx.fillStyle = color;
      ctx.fillRect(-r, y * r, r * 2, r * 0.16);
    }
    ctx.fillStyle = "#c44b38";
    ctx.beginPath();
    ctx.ellipse(-r * 0.15, r * 0.28, r * 0.22, r * 0.12, -0.3, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (id === "saturn") {
    ctx.fillStyle = "#f0d7ae";
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.fillStyle = "rgba(160,120,70,0.45)";
    ctx.fillRect(-r, -r * 0.15, r * 2, r * 0.18);
    ctx.fillRect(-r, r * 0.28, r * 2, r * 0.12);
    return;
  }
  if (id === "mars") {
    ctx.fillStyle = BODY.mars;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.fillStyle = "#7a3424";
    ctx.beginPath();
    ctx.ellipse(-r * 0.1, -r * 0.05, r * 0.38, r * 0.22, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f2f2ee";
    ctx.fillRect(-r, -r, r * 2, r * 0.16);
    ctx.fillRect(-r, r * 0.72, r * 2, r * 0.28);
    return;
  }
  ctx.fillStyle = BODY[id];
  ctx.fillRect(-r, -r, r * 2, r * 2);
  if (id === "venus") {
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fillRect(-r, -r * 0.2, r * 2, r * 0.12);
    ctx.fillRect(-r, r * 0.25, r * 2, r * 0.1);
  }
  if (id === "neptune") {
    ctx.fillStyle = "#16305f";
    ctx.beginPath();
    ctx.ellipse(r * 0.15, r * 0.1, r * 0.22, r * 0.12, 0.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

const iconBuffers = new Map<number, HTMLCanvasElement>();

function iconBuffer(size: number): HTMLCanvasElement {
  const cached = iconBuffers.get(size);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  iconBuffers.set(size, canvas);
  return canvas;
}

/** Multiply the painted disk by a smooth Lambertian phase. Avoids a hard night mask. */
function shadeIcon(canvas: HTMLCanvasElement, r: number, fraction: number, sunAngle: number, softness: number): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = canvas.width;
  const img = ctx.getImageData(0, 0, size, size);
  const data = img.data;
  const phi = phaseAngleFromFraction(fraction);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (data[i + 3] === 0) continue;
      const right = (x - cx) / r;
      const down = (y - cy) / r;
      const rr = right * right + down * down;
      if (rr > 1) continue;
      const facing = Math.sqrt(Math.max(0, 1 - rr));
      const mu = lambertMu(right, down, facing, phi, sunAngle);
      const shade = terminatorShade(mu, softness);
      data[i] = Math.round(data[i]! * shade);
      data[i + 1] = Math.round(data[i + 1]! * shade);
      data[i + 2] = Math.round(data[i + 2]! * shade);
    }
  }
  ctx.putImageData(img, 0, 0);
}

function strokeRing(
  ctx: CanvasRenderingContext2D,
  r: number,
  tiltDeg: number,
  which: "back" | "front",
): void {
  const rx = r * 2.15;
  const opening = Math.max(0.04, Math.abs(Math.sin((tiltDeg * Math.PI) / 180)));
  const ry = rx * opening;
  ctx.beginPath();
  if (which === "back") ctx.ellipse(0, 0, rx, ry, 0, Math.PI, Math.PI * 2);
  else ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI);
  ctx.strokeStyle = "rgba(236, 214, 170, 0.92)";
  ctx.lineWidth = Math.max(1.4, r * 0.16);
  ctx.stroke();
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = Math.max(0.8, r * 0.045);
  ctx.stroke();
}

export function drawPlanetIcon(
  ctx: CanvasRenderingContext2D,
  size: number,
  look: Pick<QuickLook, "id" | "phaseFraction" | "sunAngle" | "subLatDeg">,
): void {
  const r = size * 0.3;
  const buffer = iconBuffer(size);
  const g = buffer.getContext("2d");
  if (!g) return;
  g.clearRect(0, 0, size, size);
  g.save();
  g.translate(size / 2, size / 2);
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.clip();
  bands(g, look.id, r);
  g.restore();
  shadeIcon(buffer, r, look.phaseFraction, look.sunAngle, terminatorSoftness(look.id));
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size / 2, size / 2);
  if (look.id === "saturn") strokeRing(ctx, r, look.subLatDeg, "back");
  ctx.drawImage(buffer, -size / 2, -size / 2);
  if (look.id === "saturn") strokeRing(ctx, r, look.subLatDeg, "front");
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = Math.max(1, size * 0.015);
  ctx.stroke();
  ctx.restore();
}

/** Replaces the tab icon with the planet now on screen. apple-touch-icon stays the static orbits mark. */
export function setLiveFavicon(look: QuickLook): void {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#05070b";
  ctx.fillRect(0, 0, 64, 64);
  drawPlanetIcon(ctx, 64, look);
  const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) return;
  link.type = "image/png";
  link.href = canvas.toDataURL("image/png");
}
