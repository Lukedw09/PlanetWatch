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

/** Width × height segments for the round moons. Enough that a close silhouette stays smooth. */
export const ROUND_MOON_SEGMENTS = { width: 64, height: 40 } as const;

export function moonGeometry(name: string): THREE.BufferGeometry {
  if (name === "Phobos") return buildPotato(PHOBOS_SPEC);
  if (name === "Deimos") return buildPotato(DEIMOS_SPEC);
  return new THREE.SphereGeometry(1, ROUND_MOON_SEGMENTS.width, ROUND_MOON_SEGMENTS.height);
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

/**
 * Spacecraft mosaics in `public/textures/moons/`.
 * Galilean maps are USGS Galileo/Voyager color (or tinted) globals at 2K.
 * Saturn's icy moons are USGS Cassini globals. Phobos is the USGS Viking mosaic.
 * Deimos is the public-domain Viking/MRO cylindrical mosaic (Stooke / NASA PDS).
 * Titan is a Cassini-style visible-light haze, not a surface photo.
 * Bump maps are a high-pass of each mosaic's luminance.
 */
export interface MoonAsset {
  map: string;
  bump: string | null;
  /** MeshStandardMaterial bumpScale on the unit-radius moon. */
  bumpScale: number;
  /** Solid color shown until `map` finishes loading. */
  albedo: string;
  width: number;
  height: number;
  bumpWidth: number;
  bumpHeight: number;
}

export const MOON_ASSETS: Record<string, MoonAsset> = {
  Io: { map: "io.jpg", bump: "io_bump.jpg", bumpScale: 0.045, albedo: "#e2a33a", width: 2048, height: 1024, bumpWidth: 1024, bumpHeight: 512 },
  Europa: { map: "europa.jpg", bump: "europa_bump.jpg", bumpScale: 0.018, albedo: "#f4f7fb", width: 2048, height: 1024, bumpWidth: 1024, bumpHeight: 512 },
  Ganymede: { map: "ganymede.jpg", bump: "ganymede_bump.jpg", bumpScale: 0.036, albedo: "#b7a48a", width: 2048, height: 1024, bumpWidth: 1024, bumpHeight: 512 },
  Callisto: { map: "callisto.jpg", bump: "callisto_bump.jpg", bumpScale: 0.05, albedo: "#6e655c", width: 2048, height: 1024, bumpWidth: 1024, bumpHeight: 512 },
  Tethys: { map: "tethys.jpg", bump: "tethys_bump.jpg", bumpScale: 0.04, albedo: "#f7f4ee", width: 1024, height: 512, bumpWidth: 512, bumpHeight: 256 },
  Dione: { map: "dione.jpg", bump: "dione_bump.jpg", bumpScale: 0.038, albedo: "#e7e2d8", width: 1024, height: 512, bumpWidth: 512, bumpHeight: 256 },
  Rhea: { map: "rhea.jpg", bump: "rhea_bump.jpg", bumpScale: 0.042, albedo: "#d4cdc2", width: 1024, height: 512, bumpWidth: 512, bumpHeight: 256 },
  Titan: { map: "titan.jpg", bump: null, bumpScale: 0, albedo: "#e2a84a", width: 1024, height: 512, bumpWidth: 0, bumpHeight: 0 },
  Phobos: { map: "phobos.jpg", bump: "phobos_bump.jpg", bumpScale: 0.05, albedo: "#4a433c", width: 1024, height: 512, bumpWidth: 512, bumpHeight: 256 },
  Deimos: { map: "deimos.jpg", bump: "deimos_bump.jpg", bumpScale: 0.028, albedo: "#8a8074", width: 1024, height: 512, bumpWidth: 512, bumpHeight: 256 },
};

export function moonAsset(name: string): MoonAsset | undefined {
  return MOON_ASSETS[name];
}

/** Equirectangular maps: repeat across the date line, clamp at the poles, sRGB for color. */
export function configureMoonTexture(tex: THREE.Texture, kind: "color" | "bump"): void {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = kind === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
}

