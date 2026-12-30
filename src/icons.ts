import type { QuickLook, ViewId } from "./ephemeris";
import { lambertMu, phaseAngleFromFraction, terminatorShade, terminatorSoftness } from "./shade";

const BODY: Record<ViewId, string> = {
  mercury: "#b7b4ae",
  venus: "#f0d7ae",
  mars: "#c4633a",
  jupiter: "#e2c09a",
  saturn: "#ecd3a4",
  uranus: "#c5ece8",
  neptune: "#3d6fbf",
  earth: "#3d7ec4",
};

function bands(ctx: CanvasRenderingContext2D, id: ViewId, r: number): void {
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
  if (id === "earth") {
    ctx.fillStyle = "#2f8a4a";
    ctx.beginPath();
    ctx.ellipse(-r * 0.18, -r * 0.08, r * 0.42, r * 0.28, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d8c49a";
    ctx.beginPath();
    ctx.ellipse(r * 0.28, r * 0.12, r * 0.22, r * 0.16, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f2f4f6";
    ctx.fillRect(-r, -r, r * 2, r * 0.18);
    ctx.fillRect(-r, r * 0.78, r * 2, r * 0.22);
    return;
  }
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

/** Saturn distance-bar / menu icon. The ring stays inside `size` and the globe is centered. */
export function saturnIconGeometry(size: number, tiltDeg: number): { globe: number; rx: number; ry: number } {
  const pad = Math.max(1.2, size * 0.035);
  const rx = size / 2 - pad;
  const globe = rx / 2.05;
  const opening = Math.abs(Math.sin((tiltDeg * Math.PI) / 180));
  const ry = Math.max(size * 0.028, rx * opening);
  return { globe, rx, ry };
}

function fillIconRing(
  ctx: CanvasRenderingContext2D,
  geo: { globe: number; rx: number; ry: number },
  tiltDeg: number,
  which: "back" | "front",
): void {
  const inner = Math.max(geo.globe * 1.16, geo.rx * 0.58);
  const outer = geo.rx;
  const scaleY = geo.ry / geo.rx;
  const frontSouth = tiltDeg >= 0;
  const dirY = which === "front" ? (frontSouth ? 1 : -1) : frontSouth ? -1 : 1;
  ctx.save();
  ctx.beginPath();
  const R = outer * 4;
  ctx.rect(-R, dirY > 0 ? -0.6 : -R, R * 2, R + 0.6);
  ctx.clip();
  ctx.scale(1, Math.max(0.04, scaleY));
  ctx.beginPath();
  ctx.arc(0, 0, outer, 0, Math.PI * 2);
  ctx.arc(0, 0, inner, 0, Math.PI * 2, true);
  ctx.fillStyle = which === "front" ? "rgba(244, 226, 196, 0.96)" : "rgba(186, 164, 128, 0.78)";
  ctx.fill("evenodd");
  ctx.restore();
}

export function drawPlanetIcon(
  ctx: CanvasRenderingContext2D,
  size: number,
  look: Pick<QuickLook, "id" | "phaseFraction" | "sunAngle" | "subLatDeg">,
): void {
  const saturn = look.id === "saturn";
  const geo = saturn ? saturnIconGeometry(size, look.subLatDeg) : null;
  const r = geo ? geo.globe : size * 0.32;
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
  ctx.imageSmoothingEnabled = true;
  if (geo) fillIconRing(ctx, geo, look.subLatDeg, "back");
  ctx.drawImage(buffer, -size / 2, -size / 2);
  if (geo) fillIconRing(ctx, geo, look.subLatDeg, "front");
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
