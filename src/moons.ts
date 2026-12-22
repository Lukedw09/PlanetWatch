import * as THREE from "three";

/** Full diameters in kilometers, x (long) × y × z. */
const PHOBOS_AXES: [number, number, number] = [27, 22, 18];
const DEIMOS_AXES: [number, number, number] = [15, 12.2, 10.4];

interface Crater {
  lat: number;
  lon: number;
  /** Angular radius, radians. */
  radius: number;
  /** Depth as a fraction of the mean radius. */
  depth: number;
}

export interface PotatoSpec {
  axes: [number, number, number];
  roughness: number;
  craters: Crater[];
  seed: number;
  widthSegments: number;
  heightSegments: number;
}

export const PHOBOS_SPEC: PotatoSpec = {
  axes: PHOBOS_AXES,
  roughness: 0.055,
  seed: 11,
  widthSegments: 56,
  heightSegments: 36,
  craters: [
    { lat: 2, lon: 8, radius: 0.62, depth: 0.2 },
    { lat: 28, lon: 140, radius: 0.28, depth: 0.07 },
    { lat: -35, lon: -70, radius: 0.22, depth: 0.055 },
    { lat: 12, lon: 210, radius: 0.18, depth: 0.04 },
  ],
};

export const DEIMOS_SPEC: PotatoSpec = {
  axes: DEIMOS_AXES,
  roughness: 0.02,
  seed: 29,
  widthSegments: 48,
  heightSegments: 32,
  craters: [
    { lat: 8, lon: 40, radius: 0.22, depth: 0.035 },
    { lat: -20, lon: 160, radius: 0.16, depth: 0.025 },
  ],
};

function hash(n: number): number {
  let x = n | 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  x = (x ^ (x >>> 16)) >>> 0;
  return x / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const tx = fade(x - x0);
  const ty = fade(y - y0);
  const tz = fade(z - z0);
  const at = (ix: number, iy: number, iz: number) =>
    hash(Math.imul(ix + seed, 73856093) ^ Math.imul(iy, 19349663) ^ Math.imul(iz, 83492791));
  let acc = 0;
  for (let dz = 0; dz <= 1; dz++) {
    const wz = dz === 0 ? 1 - tz : tz;
    for (let dy = 0; dy <= 1; dy++) {
      const wy = dy === 0 ? 1 - ty : ty;
      for (let dx = 0; dx <= 1; dx++) {
        const wx = dx === 0 ? 1 - tx : tx;
        acc += wx * wy * wz * at(x0 + dx, y0 + dy, z0 + dz);
      }
    }
  }
  return acc * 2 - 1;
}

function fbm(x: number, y: number, z: number, seed: number): number {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < 4; i++) {
    sum += amp * valueNoise(x * freq, y * freq, z * freq, seed + i * 17);
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
  }
  return sum / norm;
}

function craterDip(nx: number, ny: number, nz: number, crater: Crater): number {
  const lat = (crater.lat * Math.PI) / 180;
  const lon = (crater.lon * Math.PI) / 180;
  const cx = Math.cos(lat) * Math.cos(lon);
  const cy = Math.cos(lat) * Math.sin(lon);
  const cz = Math.sin(lat);
  const d = Math.max(-1, Math.min(1, nx * cx + ny * cy + nz * cz));
  const ang = Math.acos(d);
  if (ang >= crater.radius) return 0;
  const t = ang / crater.radius;
  const bowl = Math.cos((t * Math.PI) / 2);
  return crater.depth * bowl * bowl;
}

export function semiAxes(axes: [number, number, number]): [number, number, number] {
  const a = axes[0] / 2;
  const b = axes[1] / 2;
  const c = axes[2] / 2;
  const mean = (a + b + c) / 3;
  return [a / mean, b / mean, c / mean];
}

/** Unit-mean-radius potato. +X is the long axis and, for Phobos, the Mars-facing side with Stickney. */
export function buildPotato(spec: PotatoSpec): THREE.BufferGeometry {
  const [sx, sy, sz] = semiAxes(spec.axes);
  const w = spec.widthSegments;
  const h = spec.heightSegments;
  const positions = new Float32Array((w + 1) * (h + 1) * 3);
  const uvs = new Float32Array((w + 1) * (h + 1) * 2);
  let p = 0;
  for (let iy = 0; iy <= h; iy++) {
    const v = iy / h;
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    const sinLat = Math.sin(lat);
    for (let ix = 0; ix <= w; ix++) {
      const u = ix / w;
      const lon = u * Math.PI * 2 - Math.PI;
      const nx = cosLat * Math.cos(lon);
      const ny = cosLat * Math.sin(lon);
      const nz = sinLat;
      let radial = 1;
      radial += spec.roughness * fbm(nx * 2.2, ny * 2.2, nz * 2.2, spec.seed);
      for (const crater of spec.craters) radial -= craterDip(nx, ny, nz, crater);
      radial = Math.max(0.45, radial);
      positions[p * 3] = nx * sx * radial;
      positions[p * 3 + 1] = nz * sz * radial;
      positions[p * 3 + 2] = ny * sy * radial;
      uvs[p * 2] = u;
      uvs[p * 2 + 1] = v;
      p += 1;
    }
  }
  const indices: number[] = [];
  const stride = w + 1;
  for (let iy = 0; iy < h; iy++) {
    for (let ix = 0; ix < w; ix++) {
      const a = iy * stride + ix;
      const b = a + stride;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function shapeRelief(spec: PotatoSpec): { axes: [number, number, number]; relief: number } {
  const geo = buildPotato(spec);
  const pos = geo.getAttribute("position");
  const [sx, sy, sz] = semiAxes(spec.axes);
  let sum = 0;
  let sumSq = 0;
  const n = pos.count;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const radius = Math.hypot(x / sx, y / sz, z / sy);
    sum += radius;
    sumSq += radius * radius;
  }
  const mean = sum / n;
  const relief = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  geo.dispose();
  return { axes: semiAxes(spec.axes), relief };
}

const ROUND = new Set(["Io", "Europa", "Ganymede", "Callisto", "Tethys", "Dione", "Rhea", "Titan"]);

export function moonGeometry(name: string): THREE.BufferGeometry {
  if (name === "Phobos") return buildPotato(PHOBOS_SPEC);
  if (name === "Deimos") return buildPotato(DEIMOS_SPEC);
  const segments = ROUND.has(name) ? 40 : 28;
  return new THREE.SphereGeometry(1, segments, Math.round(segments * 0.7));
}

export function moonRoughness(name: string): number {
  switch (name) {
    case "Io":
      return 0.72;
    case "Europa":
      return 0.28;
    case "Ganymede":
      return 0.62;
    case "Callisto":
      return 0.88;
    case "Titan":
      return 0.5;
    case "Tethys":
    case "Dione":
    case "Enceladus":
      return 0.32;
    case "Rhea":
      return 0.55;
    case "Phobos":
      return 0.96;
    case "Deimos":
      return 0.9;
    default:
      return 0.7;
  }
}

interface Paint {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
}

function dot(p: Paint, x: number, y: number, r: number, color: string): void {
  p.ctx.fillStyle = color;
  p.ctx.beginPath();
  p.ctx.arc(x, y, r, 0, Math.PI * 2);
  p.ctx.fill();
}

function paintIo(p: Paint): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = "#e2a33a";
  ctx.fillRect(0, 0, w, h);
  const blobs: [number, number, number, string][] = [
    [0.18, 0.42, 0.16, "#f2d48a"],
    [0.46, 0.3, 0.12, "#c44728"],
    [0.62, 0.55, 0.2, "#f0e2a4"],
    [0.78, 0.38, 0.1, "#8d2c1c"],
    [0.3, 0.7, 0.14, "#d4552a"],
    [0.88, 0.72, 0.11, "#5a3a28"],
    [0.1, 0.2, 0.08, "#f6e7b0"],
  ];
  for (const [u, v, r, color] of blobs) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(u * w, v * h, r * w, r * h * 0.7, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 28; i++) {
    dot(p, hash(i * 3) * w, hash(i * 5 + 2) * h, 2 + hash(i + 9) * 7, hash(i) > 0.5 ? "#f4e2a0" : "#6a3018");
  }
}

function paintEuropa(p: Paint): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = "#f4f7fb";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(168, 90, 72, 0.8)";
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    const y = (0.12 + i * 0.09) * h;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.3, y + (i % 2 ? -18 : 16), w * 0.62, y + (i % 2 ? 22 : -14), w, y + 6);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(120, 70, 58, 0.55)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(w * 0.2, 0);
  ctx.bezierCurveTo(w * 0.35, h * 0.4, w * 0.15, h * 0.7, w * 0.4, h);
  ctx.stroke();
}

function paintGanymede(p: Paint): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = "#c8b59a";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#6e6258";
  ctx.fillRect(0, h * 0.15, w * 0.42, h * 0.7);
  ctx.fillStyle = "#e4d8c4";
  ctx.beginPath();
  ctx.ellipse(w * 0.68, h * 0.42, w * 0.22, h * 0.28, -0.4, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 40; i++) {
    dot(p, hash(i + 4) * w, hash(i * 7) * h, 1.5 + hash(i * 2) * 4, "rgba(40,30,24,0.35)");
  }
}

function paintCallisto(p: Paint): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = "#4a433c";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const x = hash(i * 11) * w;
    const y = hash(i * 13 + 1) * h;
    const r = 2 + hash(i * 17) * 8;
    dot(p, x, y, r, "rgba(20,16,14,0.45)");
    dot(p, x, y, r * 0.45, hash(i) > 0.7 ? "#a89880" : "#6a5e52");
  }
}

function paintIce(p: Paint, base: string, cracks: string, craters: number): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = cracks;
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(hash(i) * w, hash(i + 3) * h);
    ctx.lineTo(hash(i + 8) * w, hash(i + 12) * h);
    ctx.stroke();
  }
  for (let i = 0; i < craters; i++) {
    dot(p, hash(i * 19) * w, hash(i * 23) * h, 1 + hash(i) * 3, "rgba(80,90,100,0.28)");
  }
}

function paintTitan(p: Paint): void {
  const { ctx, w, h } = p;
  const grd = ctx.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, "#f0c27a");
  grd.addColorStop(0.45, "#e09a45");
  grd.addColorStop(1, "#c47a32");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "rgba(255, 220, 160, 0.28)";
  ctx.fillRect(0, h * 0.3, w, h * 0.08);
  ctx.fillStyle = "rgba(120, 70, 30, 0.18)";
  ctx.fillRect(0, h * 0.62, w, h * 0.1);
}

function paintPhobos(p: Paint): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = "#3a342e";
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    dot(p, hash(i * 9) * w, hash(i * 4) * h, 1 + hash(i) * 5, hash(i + 2) > 0.6 ? "#2a2622" : "#5c5348");
  }
  ctx.fillStyle = "#241e1a";
  ctx.beginPath();
  ctx.ellipse(w * 0.52, h * 0.5, w * 0.16, h * 0.28, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#6a5e52";
  ctx.lineWidth = 3;
  ctx.stroke();
}

function paintDeimos(p: Paint): void {
  const { ctx, w, h } = p;
  const grd = ctx.createLinearGradient(0, 0, w, h);
  grd.addColorStop(0, "#8d8478");
  grd.addColorStop(1, "#6e665c");
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 24; i++) {
    dot(p, hash(i * 3) * w, hash(i * 8) * h, 2 + hash(i) * 6, "rgba(60,54,48,0.25)");
  }
}

export function paintMoonMap(name: string, canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const p = { ctx, w: canvas.width, h: canvas.height };
  switch (name) {
    case "Io":
      paintIo(p);
      break;
    case "Europa":
      paintEuropa(p);
      break;
    case "Ganymede":
      paintGanymede(p);
      break;
    case "Callisto":
      paintCallisto(p);
      break;
    case "Titan":
      paintTitan(p);
      break;
    case "Tethys":
      paintIce(p, "#f7f4ee", "rgba(170,190,200,0.7)", 8);
      break;
    case "Dione":
      paintIce(p, "#e7e2d8", "rgba(140,150,160,0.65)", 16);
      break;
    case "Rhea":
      paintIce(p, "#d4cdc2", "rgba(90,90,96,0.4)", 30);
      break;
    case "Phobos":
      paintPhobos(p);
      break;
    case "Deimos":
      paintDeimos(p);
      break;
    default:
      ctx.fillStyle = "#d9d4cc";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}

const textures = new Map<string, HTMLCanvasElement>();

const lockRadial = new THREE.Vector3();
const lockPole = new THREE.Vector3();
const lockX = new THREE.Vector3();
const lockY = new THREE.Vector3();
const lockZ = new THREE.Vector3();
const lockBasis = new THREE.Matrix4();

/**
 * Astronomy EQJ, with +Z north, into the y-up scene frame used by the planet stage.
 * (x, y, z) → (x, z, −y). The same map is applied to moon positions and to the pole.
 */
export function sceneVector(v: { x: number; y: number; z: number }): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.z, -v.y);
}

/**
 * Orientation of a tidally locked moon.
 * Local +X points at the planet (the near face; Stickney on Phobos).
 * Local +Y stays parallel to the orbit pole, which is the planet's north,
 * so the spin axis does not tumble when the moon crosses in front of the
 * planet, behind it, or through a coordinate axis.
 * Local +Z completes a right-handed frame and tracks the direction of motion.
 * `setFromUnitVectors` is not used: that shortest-arc rotation flips 180°
 * when the outward direction passes the opposite of the source axis.
 */
export function tidalLockQuaternion(
  position: THREE.Vector3,
  pole: THREE.Vector3,
  target = new THREE.Quaternion(),
): THREE.Quaternion {
  if (position.lengthSq() < 1e-18 || pole.lengthSq() < 1e-18) return target.identity();
  lockRadial.copy(position).normalize();
  lockX.copy(lockRadial).multiplyScalar(-1);
  lockPole.copy(pole).normalize();
  lockY.copy(lockPole).addScaledVector(lockRadial, -lockPole.dot(lockRadial));
  if (lockY.lengthSq() < 1e-10) {
    lockZ.set(Math.abs(lockRadial.x) < 0.9 ? 1 : 0, 0, Math.abs(lockRadial.x) < 0.9 ? 0 : 1);
    lockY.crossVectors(lockZ, lockRadial);
  }
  lockY.normalize();
  lockZ.crossVectors(lockX, lockY).normalize();
  lockY.crossVectors(lockZ, lockX).normalize();
  lockBasis.makeBasis(lockX, lockY, lockZ);
  return target.setFromRotationMatrix(lockBasis);
}

export function moonMap(name: string): HTMLCanvasElement {
  const cached = textures.get(name);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  paintMoonMap(name, canvas);
  textures.set(name, canvas);
  return canvas;
}
