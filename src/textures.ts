import type { ViewId } from "./ephemeris";

type RGB = [number, number, number];

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function hash(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function angDiff(a: number, b: number): number {
  let d = a - b;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

function paint(
  w: number,
  h: number,
  fn: (lon: number, lat: number, n: number) => RGB,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let y = 0; y < h; y++) {
    const lat = 90 - ((y + 0.5) / h) * 180;
    for (let x = 0; x < w; x++) {
      const lon = ((x + 0.5) / w) * 360;
      const [r, g, b] = fn(lon, lat, hash(x, y));
      const i = (y * w + x) * 4;
      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function jupiter(lon: number, lat: number, n: number): RGB {
  const warp = lat + 1.7 * Math.sin(lon * 0.04 + lat * 0.02) + 0.7 * Math.sin(lon * 0.09);
  const zones: { lat: number; color: RGB }[] = [
    { lat: 70, color: [168, 146, 124] },
    { lat: 48, color: [198, 170, 142] },
    { lat: 38, color: [132, 100, 76] },
    { lat: 24, color: [220, 192, 160] },
    { lat: 14, color: [116, 80, 58] },
    { lat: 4, color: [234, 210, 176] },
    { lat: -6, color: [228, 204, 168] },
    { lat: -16, color: [124, 84, 60] },
    { lat: -28, color: [176, 140, 108] },
    { lat: -40, color: [118, 88, 66] },
    { lat: -55, color: [188, 160, 132] },
    { lat: -75, color: [154, 130, 108] },
  ];
  let c = zones[0]!.color;
  let matched = false;
  for (let i = 0; i < zones.length - 1; i++) {
    const a = zones[i]!;
    const b = zones[i + 1]!;
    if (warp <= a.lat && warp >= b.lat) {
      const t = (a.lat - warp) / (a.lat - b.lat);
      const smooth = t * t * (3 - 2 * t);
      c = mix(a.color, b.color, smooth);
      matched = true;
      break;
    }
  }
  if (!matched) c = warp > zones[0]!.lat ? zones[0]!.color : zones[zones.length - 1]!.color;
  c = mix(c, [c[0] + 26, c[1] + 18, c[2] + 12], (n - 0.5) * 0.45);
  const dlon = angDiff(lon, 180);
  const e = (dlon / 9.2) ** 2 + ((lat + 22) / 5.4) ** 2;
  if (e < 1) c = mix(c, [186, 64, 42], 0.88 * (1 - e) ** 0.45);
  else if (e < 1.45) c = mix(c, [92, 48, 36], 0.45 * (1.45 - e));
  const oval = (angDiff(lon, 48) / 4) ** 2 + ((lat + 33) / 2.2) ** 2;
  if (oval < 1) c = mix(c, [236, 228, 214], 0.75 * (1 - oval));
  return c;
}

function saturn(lon: number, lat: number, n: number): RGB {
  const warp = lat + Math.sin(lon * 0.05) * 1.2;
  let c: RGB;
  if (Math.abs(warp) < 8) c = [236, 214, 170];
  else if (Math.abs(warp) < 18) c = [196, 164, 112];
  else if (Math.abs(warp) < 32) c = [224, 198, 150];
  else if (Math.abs(warp) < 48) c = [176, 146, 102];
  else c = [210, 184, 142];
  return mix(c, [c[0] + 18, c[1] + 14, c[2] + 8], (n - 0.5) * 0.4);
}

function mars(lon: number, lat: number, n: number): RGB {
  let c: RGB = [186, 96, 58];
  const blot = (lon0: number, lat0: number, sx: number, sy: number, dark: RGB) => {
    const e = (angDiff(lon, lon0) / sx) ** 2 + ((lat - lat0) / sy) ** 2;
    if (e < 1) c = mix(c, dark, 0.82 * (1 - e));
  };
  blot(290, 8, 28, 18, [92, 42, 32]);
  blot(310, -8, 16, 22, [110, 52, 36]);
  blot(40, 25, 22, 12, [120, 58, 40]);
  blot(180, -20, 30, 14, [140, 70, 44]);
  blot(80, -35, 18, 10, [100, 48, 34]);
  if (lat > 74) c = mix([236, 236, 232], c, (90 - lat) / 16);
  if (lat < -68) c = mix([228, 228, 224], c, (lat + 90) / 22);
  return mix(c, [c[0] + 16, c[1] + 8, c[2] + 4], (n - 0.5) * 0.45);
}

function mercury(lon: number, lat: number, n: number): RGB {
  const ridge = 0.5 + 0.5 * Math.sin(lon * 0.07 + lat * 0.11);
  const base = 118 + ridge * 22 + (n - 0.5) * 28;
  return [base, base - 2, base - 4];
}

function venus(lon: number, lat: number, n: number): RGB {
  const band = Math.sin(lat * 0.18 + Math.sin(lon * 0.04) * 2);
  const c: RGB = [236, 214, 164];
  return mix(c, [214, 186, 132], 0.18 + band * 0.12 + (n - 0.5) * 0.08);
}

function uranus(lon: number, lat: number, n: number): RGB {
  const band = Math.sin(lat * 0.22 + lon * 0.01);
  return mix([198, 236, 232], [150, 196, 198], 0.25 + band * 0.08 + (n - 0.5) * 0.05);
}

function neptune(lon: number, lat: number, n: number): RGB {
  const band = Math.sin(lat * 0.2);
  let c = mix([36, 78, 170], [18, 46, 120], 0.35 + band * 0.1 + (n - 0.5) * 0.08);
  const spot = (angDiff(lon, 42) / 10) ** 2 + ((lat + 18) / 6) ** 2;
  if (spot < 1) c = mix(c, [12, 28, 72], 0.7 * (1 - spot));
  return c;
}

function earth(lon: number, lat: number, n: number): RGB {
  const geoLon = lon > 180 ? lon - 360 : lon;
  let c: RGB = [28, 72, 138];
  const land = (lon0: number, lat0: number, sx: number, sy: number, color: RGB) => {
    const e = (angDiff(geoLon, lon0) / sx) ** 2 + ((lat - lat0) / sy) ** 2;
    if (e < 1) c = mix(c, color, 0.88 * (1 - e) ** 0.55);
  };
  land(-100, 45, 38, 22, [86, 122, 62]);
  land(-60, -8, 22, 28, [54, 110, 52]);
  land(20, 8, 28, 32, [168, 142, 78]);
  land(25, 50, 30, 16, [92, 124, 70]);
  land(90, 50, 50, 22, [120, 128, 72]);
  land(134, -25, 20, 14, [176, 132, 78]);
  if (lat > 72) c = mix([236, 240, 242], c, (90 - lat) / 18);
  if (lat < -68) c = mix([232, 236, 240], c, (lat + 90) / 22);
  return mix(c, [c[0] + 10, c[1] + 10, c[2] + 8], (n - 0.5) * 0.2);
}

function craters(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let a = 11;
  const rand = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < 170; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const rad = (rand() < 0.08 ? 16 : 4) + rand() * 14;
    const g = ctx.createRadialGradient(x - rad * 0.28, y - rad * 0.28, rad * 0.15, x, y, rad);
    g.addColorStop(0, "rgba(232,230,226,0.7)");
    g.addColorStop(0.42, "rgba(70,68,66,0.18)");
    g.addColorStop(1, "rgba(20,20,22,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
}

const cache = new Map<ViewId, HTMLCanvasElement>();

/** Equirectangular map. Jupiter's Great Red Spot is painted at longitude 134°, latitude 22°S. */
export function planetTexture(id: ViewId): HTMLCanvasElement {
  const hit = cache.get(id);
  if (hit) return hit;
  let canvas: HTMLCanvasElement;
  if (id === "jupiter") canvas = paint(2048, 1024, jupiter);
  else if (id === "saturn") canvas = paint(2048, 1024, saturn);
  else if (id === "mars") canvas = paint(2048, 1024, mars);
  else if (id === "mercury") {
    canvas = paint(1024, 512, mercury);
    craters(canvas);
  } else if (id === "venus") canvas = paint(1024, 512, venus);
  else if (id === "uranus") canvas = paint(1024, 512, uranus);
  else if (id === "earth") canvas = paint(1024, 512, earth);
  else canvas = paint(1024, 512, neptune);
  cache.set(id, canvas);
  return canvas;
}
