import {
  Body,
  Elongation,
  Equator,
  GeoVector,
  HelioVector,
  Horizon,
  Illumination,
  JupiterMoons,
  Observer,
  RotationAxis,
  SearchAltitude,
  SearchHourAngle,
  SearchMaxElongation,
  SearchRelativeLongitude,
  SearchRiseSet,
  type Vector,
} from "astronomy-engine";

/** Default observer. Los Angeles civic coordinates — never a personal address. */
export const DEFAULT_LOCATION: Location = {
  name: "Los Angeles",
  lat: 34.0522,
  lon: -118.2437,
  elevation: 0,
};

export const AU_KM = 149597870.7;

export type PlanetId =
  | "mercury"
  | "venus"
  | "mars"
  | "jupiter"
  | "saturn"
  | "uranus"
  | "neptune";

/** On-screen body: the seven menu planets, plus the Earth Easter egg. */
export type ViewId = PlanetId | "earth";

export type SeeLevel = "eye" | "bino" | "scope";
export type ViewLabel = "Naked eye" | "Binoculars" | "Telescope" | "Near Sun";

export interface Location {
  name: string;
  lat: number;
  lon: number;
  elevation: number;
  /** IANA time zone from the city search, when the user picked a place. */
  timezone?: string;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Basis {
  x: Vec3;
  y: Vec3;
  z: Vec3;
}

export interface PlanetProfile {
  id: ViewId;
  name: string;
  body: Body;
  radiusKm: number;
  /** Geocentric distance range used by the distance bar, in AU. */
  minAu: number;
  maxAu: number;
  kind: "inner" | "outer";
  /** Typical angular diameter, arcseconds, used only to damp apparent-size scaling. */
  refArcsec: number;
  color: string;
}

/** Mean obliquity. The live globe uses RotationAxis; this is the readout value. */
export const EARTH_AXIAL_TILT_DEG = 23.44;
export const EARTH_RADIUS_KM = 6371;
/** Perihelion-to-aphelion span used by the Earth–Sun distance bar. */
export const EARTH_SUN_MIN_AU = 0.983;
export const EARTH_SUN_MAX_AU = 1.017;

export const EARTH_PROFILE: PlanetProfile = {
  id: "earth",
  name: "Earth",
  body: Body.Earth,
  radiusKm: EARTH_RADIUS_KM,
  minAu: EARTH_SUN_MIN_AU,
  maxAu: EARTH_SUN_MAX_AU,
  kind: "inner",
  refArcsec: 1800,
  color: "#6aa6e0",
};

export const PLANETS: readonly (PlanetProfile & { id: PlanetId })[] = [
  { id: "mercury", name: "Mercury", body: Body.Mercury, radiusKm: 2439.7, minAu: 0.46, maxAu: 1.48, kind: "inner", refArcsec: 8, color: "#c5c1b8" },
  { id: "venus", name: "Venus", body: Body.Venus, radiusKm: 6051.8, minAu: 0.26, maxAu: 1.74, kind: "inner", refArcsec: 25, color: "#f3e2b8" },
  { id: "mars", name: "Mars", body: Body.Mars, radiusKm: 3396.2, minAu: 0.36, maxAu: 2.7, kind: "outer", refArcsec: 12, color: "#c4633a" },
  { id: "jupiter", name: "Jupiter", body: Body.Jupiter, radiusKm: 71492, minAu: 3.9, maxAu: 6.5, kind: "outer", refArcsec: 42, color: "#d8b48a" },
  { id: "saturn", name: "Saturn", body: Body.Saturn, radiusKm: 60268, minAu: 7.9, maxAu: 11.2, kind: "outer", refArcsec: 18, color: "#e6d2a2" },
  { id: "uranus", name: "Uranus", body: Body.Uranus, radiusKm: 25559, minAu: 17.0, maxAu: 21.2, kind: "outer", refArcsec: 3.7, color: "#c5ece8" },
  { id: "neptune", name: "Neptune", body: Body.Neptune, radiusKm: 24764, minAu: 28.7, maxAu: 31.4, kind: "outer", refArcsec: 2.3, color: "#3d6fbf" },
] as const;

export function isPlanetId(id: string): id is PlanetId {
  return PLANETS.some((planet) => planet.id === id);
}

export function isEarthView(id: string): id is "earth" {
  return id === "earth";
}

export const SATURN_RING_OUTER_KM = 136775;

const JUPITER_RADIUS_KM = 71492;
/**
 * Longitude of the Great Red Spot in `public/textures/jupiter.jpg`.
 * Measured on the bundled Solar System Scope map: 0 is the left edge.
 */
export const JUPITER_GRS_TEXTURE_LON = 134;
/**
 * Those equirectangular maps put longitude 0 in the center of the image,
 * so the left edge (our texture longitude 0) is 180°.
 */
export const CENTERED_MAP_OFFSET = 180;
const GRS_EPOCH_MS = Date.UTC(2026, 5, 1);
const GRS_EPOCH_LON = 91;
/** JUPOS / Sky & Telescope linear drift: +1.75° of System II per mean month after 1 June 2026. */
const GRS_DRIFT_DEG_PER_DAY = 1.75 / 30.436875;

export interface MoonSample {
  name: string;
  color: string;
  radiusKm: number;
  /** Planet-centric EQJ position in AU. */
  position: Vec3;
  eastAu: number;
  northAu: number;
  frontAu: number;
  onDisk: boolean;
  shadowOnDisk: boolean;
  /** Point where the shadow meets the planet, EQJ AU. */
  shadow?: Vec3;
}

export interface MoonEvent {
  time: Date;
  name: string;
  kind: "transit" | "shadow";
  text: string;
}

export interface QuickLook {
  id: ViewId;
  name: string;
  altitudeDeg: number;
  azimuthDeg: number;
  magnitude: number;
  elongationDeg: number;
  phaseFraction: number;
  phaseAngleDeg: number;
  above: boolean;
  label: ViewLabel;
  /** Radians from celestial north toward east, pointing at the Sun on the sky. */
  sunAngle: number;
  /** Sub-Earth latitude, degrees. Positive when the north pole tilts toward Earth. */
  subLatDeg: number;
}

export interface PlanetSnapshot extends QuickLook {
  id: ViewId;
  date: Date;
  distanceAu: number;
  distanceKm: number;
  minAu: number;
  maxAu: number;
  angularDiameterArcsec: number;
  illuminationPct: number;
  raHours: number;
  decDeg: number;
  visibility: string;
  north: Vec3;
  toEarth: Vec3;
  toSun: Vec3;
  /**
   * Texture longitude that faces Earth.
   * Jupiter textures are painted in System II with the Great Red Spot at texture longitude 134°.
   */
  subLonDeg: number;
  grsLon: number | null;
  grsTransit: Date | null;
  ringTiltDeg: number | null;
  ringFace: "north" | "south" | "edge" | null;
  ringSpanArcsec: number | null;
  moons: MoonSample[];
  moonEvent: MoonEvent | null;
  daysToOpposition: number | null;
  daysToMaxElongation: number | null;
  maxElongationDeg: number | null;
  maxElongationKind: "eastern" | "western" | null;
  sunAltitudeDeg: number;
  rise: Date | null;
  transit: Date | null;
  set: Date | null;
  best: Date | null;
  badge: string;
}

export function profile(id: ViewId): PlanetProfile {
  if (id === "earth") return EARTH_PROFILE;
  const found = PLANETS.find((p) => p.id === id);
  if (!found) throw new Error(`Unknown planet ${id}`);
  return found;
}

export function makeObserver(loc: Location): Observer {
  return new Observer(loc.lat, loc.lon, loc.elevation || 0);
}

export function julianDay(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

export function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function lengthOf(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function norm(a: Vec3): Vec3 {
  const L = lengthOf(a) || 1;
  return scale(a, 1 / L);
}

export function rodrigues(v: Vec3, axis: Vec3, angle: number): Vec3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = dot(v, axis);
  const cr = cross(axis, v);
  return add(add(scale(v, c), scale(cr, s)), scale(axis, d * (1 - c)));
}

export function vFrom(v: Vector): Vec3 {
  return { x: v.x, y: v.y, z: v.z };
}

/**
 * Body frame whose +Z is north and whose sub-Earth longitude is `subLonDeg`.
 * Longitude increases from +X toward +Y, right-handed about north.
 * A positive longitude offset from the central meridian lands on the east limb
 * (the side that rotates onto the meridian for a prograde System II feature).
 */
export function planetBasis(north: Vec3, toEarth: Vec3, subLonDeg: number): Basis {
  const Z = norm(north);
  const T = norm(toEarth);
  const sinLat = clamp(dot(T, Z), -1, 1);
  const eq = sub(T, scale(Z, sinLat));
  const eqLen = lengthOf(eq);
  let eqDir: Vec3;
  if (eqLen < 1e-8) {
    const tmp = Math.abs(Z.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    eqDir = norm(cross(tmp, Z));
  } else {
    eqDir = scale(eq, 1 / eqLen);
  }
  const lon = (subLonDeg * Math.PI) / 180;
  // Increasing longitude points east on the sky, so a spot that has not
  // yet reached the central meridian sits on the eastern limb.
  const X = norm(rodrigues(eqDir, Z, lon));
  const Y = norm(cross(X, Z));
  return { x: X, y: Y, z: Z };
}

export function surfacePoint(basis: Basis, latDeg: number, lonDeg: number): Vec3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cl = Math.cos(lat);
  return add(
    add(scale(basis.x, cl * Math.cos(lon)), scale(basis.y, cl * Math.sin(lon))),
    scale(basis.z, Math.sin(lat)),
  );
}

/** Sky axes with the observer looking toward the planet, celestial north up. East is left. */
export function skyAxes(north: Vec3, toEarth: Vec3): { east: Vec3; north: Vec3; front: Vec3 } {
  const front = norm(toEarth);
  const pole = norm(north);
  const proj = sub(pole, scale(front, dot(pole, front)));
  const nProj = lengthOf(proj) < 1e-8 ? { x: 0, y: 0, z: 1 } : norm(proj);
  const west = norm(cross(nProj, front));
  return { east: scale(west, -1), north: nProj, front };
}

export function projectSky(point: Vec3, axes: { east: Vec3; north: Vec3; front: Vec3 }): { east: number; north: number; front: number } {
  return {
    east: dot(point, axes.east),
    north: dot(point, axes.north),
    front: dot(point, axes.front),
  };
}

/**
 * Jupiter System II central meridian of the illuminated disk, degrees.
 * Low-precision physical ephemeris from Meeus, Astronomical Algorithms (chapter 43).
 * Includes the light-time and phase corrections, so this is the longitude facing Earth.
 */
export function jupiterCentralMeridianII(date: Date): number {
  const d = julianDay(date) - 2451545.0;
  const p = Math.PI / 180;
  const V = (172.74 + 0.00111588 * d) * p;
  const M = (357.529 + 0.9856003 * d) * p;
  const sV = Math.sin(V);
  const N = (20.02 + 0.0830853 * d) * p + 0.329 * p * sV;
  const J = (66.115 + 0.9025179 * d) * p - 0.329 * p * sV;
  const sM = Math.sin(M);
  const cM = Math.cos(M);
  const sN = Math.sin(N);
  const cN = Math.cos(N);
  const s2M = Math.sin(2 * M);
  const c2M = Math.cos(2 * M);
  const s2N = Math.sin(2 * N);
  const c2N = Math.cos(2 * N);
  const A = 1.915 * p * sM + 0.02 * p * s2M;
  const B = 5.555 * p * sN + 0.168 * p * s2N;
  const K = J + A - B;
  const R = 1.00014 - 0.01671 * cM - 0.00014 * c2M;
  const r = 5.20872 - 0.25208 * cN - 0.00611 * c2N;
  const sK = Math.sin(K);
  const cK = Math.cos(K);
  const delta = Math.sqrt(r * r + R * R - 2 * r * R * cK);
  const psi = Math.asin((R / delta) * sK);
  const dd = d - delta / 173;
  let w2 = (187.23 + 870.1869088 * dd) * p + psi - B;
  let C = Math.sin(psi / 2);
  C *= C;
  if (sK > 0) C = -C;
  w2 += C;
  return norm360(w2 / p);
}

/** Great Red Spot System II longitude. 91° on 1 June 2026, drifting +1.75° per month. */
export function grsSystemIILongitude(date: Date): number {
  const days = (date.getTime() - GRS_EPOCH_MS) / 86400000;
  return norm360(GRS_EPOCH_LON + GRS_DRIFT_DEG_PER_DAY * days);
}

export function nextGrsTransit(date: Date): Date {
  let t = date.getTime();
  for (let i = 0; i < 8; i++) {
    const when = new Date(t);
    const cm = jupiterCentralMeridianII(when);
    const lon = grsSystemIILongitude(when);
    const delta = (lon - cm + 360) % 360;
    // A converged transit can land a hair past the meridian, so 360° is also done.
    if (delta < 0.03 || delta > 359.97) break;
    t += (delta / 870.27) * 86400000;
  }
  return new Date(t);
}

/** Signed sub-Earth latitude from the IAU north pole and the Earth direction. */
export function subEarthLatitude(north: Vec3, toEarth: Vec3): number {
  const s = clamp(dot(norm(north), norm(toEarth)), -1, 1);
  return (Math.asin(s) * 180) / Math.PI;
}

export function saturnRingTilt(date: Date): { deg: number; face: "north" | "south" | "edge" } {
  const axis = RotationAxis(Body.Saturn, date);
  const gc = GeoVector(Body.Saturn, date, true);
  const toEarth = scale(vFrom(gc), -1);
  const deg = subEarthLatitude(vFrom(axis.north), toEarth);
  const face = Math.abs(deg) < 0.4 ? "edge" : deg > 0 ? "north" : "south";
  return { deg, face };
}

/**
 * IAU sub-Earth longitude (degrees) from RotationAxis spin.
 * Used to turn Mars, Mercury, and the ice giants. Jupiter uses System II instead.
 */
export function iauSubEarthLongitude(id: ViewId, date: Date, toEarth: Vec3): number {
  const axis = RotationAxis(profile(id).body, date);
  const ra = axis.ra * 15 * (Math.PI / 180);
  const dec = axis.dec * (Math.PI / 180);
  const W = axis.spin * (Math.PI / 180);
  const north = {
    x: Math.cos(dec) * Math.cos(ra),
    y: Math.cos(dec) * Math.sin(ra),
    z: Math.sin(dec),
  };
  const node = { x: -Math.sin(ra), y: Math.cos(ra), z: 0 };
  const xAxis = rodrigues(node, north, W);
  const yAxis = cross(north, xAxis);
  const lon = Math.atan2(dot(toEarth, yAxis), dot(toEarth, xAxis));
  return norm360((lon * 180) / Math.PI);
}

const GALILEAN = [
  { key: "io" as const, name: "Io", color: "#e2a33a", radiusKm: 1821.6 },
  { key: "europa" as const, name: "Europa", color: "#f4f7fb", radiusKm: 1560.8 },
  { key: "ganymede" as const, name: "Ganymede", color: "#b7a48a", radiusKm: 2634.1 },
  { key: "callisto" as const, name: "Callisto", color: "#6e655c", radiusKm: 2410.3 },
];

function shadowPoint(moon: Vec3, toSun: Vec3, radiusAu: number): Vec3 | null {
  const L = norm(scale(toSun, -1));
  const b = dot(moon, L);
  const c = dot(moon, moon) - radiusAu * radiusAu;
  const disc = b * b - c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = -b - s;
  const t2 = -b + s;
  const t = t1 > 1e-8 ? t1 : t2;
  if (t <= 0) return null;
  return add(moon, scale(L, t));
}

export function galileanMoons(date: Date, north: Vec3, toEarth: Vec3, toSun: Vec3): MoonSample[] {
  const lightDays = (lengthOf(toEarth) * 499.0047838) / 86400;
  const when = new Date(date.getTime() - lightDays * 86400000);
  const moons = JupiterMoons(when);
  const axes = skyAxes(north, toEarth);
  const radiusAu = JUPITER_RADIUS_KM / AU_KM;
  return GALILEAN.map((g) => {
    const sv = moons[g.key];
    const position = { x: sv.x, y: sv.y, z: sv.z };
    const sky = projectSky(position, axes);
    const rho = Math.hypot(sky.east, sky.north);
    const onDisk = rho < radiusAu && sky.front > 0;
    const shadow = shadowPoint(position, toSun, radiusAu);
    let shadowOnDisk = false;
    if (shadow) {
      const ss = projectSky(shadow, axes);
      shadowOnDisk = Math.hypot(ss.east, ss.north) < radiusAu * 0.995 && ss.front > 0;
    }
    return {
      name: g.name,
      color: g.color,
      radiusKm: g.radiusKm,
      position,
      eastAu: sky.east,
      northAu: sky.north,
      frontAu: sky.front,
      onDisk,
      shadowOnDisk,
      shadow: shadow ?? undefined,
    };
  });
}

const SATURN_MOONS = [
  { name: "Tethys", aKm: 295000, periodDays: 1.887802, L0: 335.3, color: "#f7f4ee", radiusKm: 531 },
  { name: "Dione", aKm: 377700, periodDays: 2.736916, L0: 328.0, color: "#e7e2d8", radiusKm: 561 },
  { name: "Rhea", aKm: 527200, periodDays: 4.517503, L0: 75.8, color: "#d4cdc2", radiusKm: 764 },
  { name: "Titan", aKm: 1221900, periodDays: 15.945448, L0: 90.0, color: "#e2a84a", radiusKm: 2575 },
];

const MARS_RADIUS_KM = 3396.2;
const MARS_MOONS = [
  { name: "Phobos", radii: 2.76, periodHours: 7.6538, L0: 48, color: "#4a433c", radiusKm: 11.1 },
  { name: "Deimos", radii: 6.92, periodHours: 30.312, L0: 196, color: "#8a8074", radiusKm: 6.2 },
];

/**
 * Phobos and Deimos on circular equatorial orbits.
 * Periods and distances are the mean values (7.6538 h at 2.76 Mars radii,
 * 30.312 h at 6.92 Mars radii). Mean longitudes are measured from Mars's
 * equatorial node so the sky-east coordinate tracks the orbit as time moves.
 */
export function marsMoons(date: Date, north: Vec3, toEarth: Vec3): MoonSample[] {
  const axis = RotationAxis(Body.Mars, date);
  const ra = axis.ra * 15 * (Math.PI / 180);
  const node = norm({ x: -Math.sin(ra), y: Math.cos(ra), z: 0 });
  const pole = norm(north);
  const tangent = norm(cross(pole, node));
  const lightDays = (lengthOf(toEarth) * 499.0047838) / 86400;
  const hours = (julianDay(date) - 2451545.0 - lightDays) * 24;
  const axes = skyAxes(pole, toEarth);
  const radiusAu = MARS_RADIUS_KM / AU_KM;
  return MARS_MOONS.map((m) => {
    const u = ((m.L0 + (360 * hours) / m.periodHours) * Math.PI) / 180;
    const aAu = m.radii * radiusAu;
    const position = add(scale(node, Math.cos(u) * aAu), scale(tangent, Math.sin(u) * aAu));
    const sky = projectSky(position, axes);
    const rho = Math.hypot(sky.east, sky.north);
    return {
      name: m.name,
      color: m.color,
      radiusKm: m.radiusKm,
      position,
      eastAu: sky.east,
      northAu: sky.north,
      frontAu: sky.front,
      onDisk: rho < radiusAu && sky.front > 0,
      shadowOnDisk: false,
    };
  });
}

/**
 * Circular equatorial Saturn moons.
 * Distances and periods are JPL SAT441 mean elements at J2000; mean longitudes
 * are ω+M in the Laplace plane, measured from Saturn's equatorial node.
 */
export function saturnMoons(date: Date, north: Vec3, toEarth: Vec3): MoonSample[] {
  const axis = RotationAxis(Body.Saturn, date);
  const ra = axis.ra * 15 * (Math.PI / 180);
  const node = norm({ x: -Math.sin(ra), y: Math.cos(ra), z: 0 });
  const pole = norm(north);
  const tangent = norm(cross(pole, node));
  const lightDays = (lengthOf(toEarth) * 499.0047838) / 86400;
  const days = julianDay(date) - 2451545.0 - lightDays;
  const axes = skyAxes(pole, toEarth);
  const radiusAu = 60268 / AU_KM;
  return SATURN_MOONS.map((m) => {
    const u = ((m.L0 + (360 * days) / m.periodDays) * Math.PI) / 180;
    const aAu = m.aKm / AU_KM;
    const position = add(scale(node, Math.cos(u) * aAu), scale(tangent, Math.sin(u) * aAu));
    const sky = projectSky(position, axes);
    const rho = Math.hypot(sky.east, sky.north);
    return {
      name: m.name,
      color: m.color,
      radiusKm: m.radiusKm,
      position,
      eastAu: sky.east,
      northAu: sky.north,
      frontAu: sky.front,
      onDisk: rho < radiusAu && sky.front > 0,
      shadowOnDisk: false,
    };
  });
}

export function nextJupiterEvent(date: Date): MoonEvent | null {
  const step = 15 * 60 * 1000;
  const flagsAt = (when: Date, north: Vec3) => {
    const gc = GeoVector(Body.Jupiter, when, false);
    const hc = HelioVector(Body.Jupiter, when);
    return galileanMoons(when, north, scale(vFrom(gc), -1), scale(vFrom(hc), -1));
  };
  let north = vFrom(RotationAxis(Body.Jupiter, date).north);
  let prev = flagsAt(date, north);
  const steps = Math.round((30 * 3600000) / step);
  for (let i = 1; i <= steps; i++) {
    const t = new Date(date.getTime() + i * step);
    if (i % 12 === 0) north = vFrom(RotationAxis(Body.Jupiter, t).north);
    const cur = flagsAt(t, north);
    for (const m of cur) {
      const p = prev.find((x) => x.name === m.name);
      if (!p) continue;
      if (m.shadowOnDisk && !p.shadowOnDisk) {
        return { time: t, name: m.name, kind: "shadow", text: `${m.name}'s shadow starts across the disk` };
      }
      if (m.onDisk && !p.onDisk) {
        return { time: t, name: m.name, kind: "transit", text: `${m.name} begins a transit` };
      }
    }
    prev = cur;
  }
  return null;
}

export function viewingLabel(magnitude: number, elongationDeg: number): ViewLabel {
  if (elongationDeg < 15) return "Near Sun";
  if (magnitude <= 5.2) return "Naked eye";
  if (magnitude <= 6.6) return "Binoculars";
  return "Telescope";
}

export function visibilityBadge(magnitude: number, elongationDeg: number, altitudeDeg: number): string {
  if (elongationDeg < 12) return "Too close to Sun";
  if (magnitude > 6.6) return "Telescope needed";
  if (magnitude > 5.2) return "Binoculars";
  if (altitudeDeg < 12 && altitudeDeg > 0) return "Low";
  if (magnitude < 1.0 && elongationDeg > 20) return "Bright naked eye";
  return "Naked eye";
}

function sunAngleOnSky(toEarth: Vec3, toSun: Vec3): number {
  const axes = skyAxes({ x: 0, y: 0, z: 1 }, toEarth);
  const east = dot(toSun, axes.east);
  const up = dot(toSun, axes.north);
  return Math.atan2(east, up);
}

function altitudeOf(body: Body, date: Date, observer: Observer): { alt: number; az: number; ra: number; dec: number } {
  const eq = Equator(body, date, observer, true, true);
  const hor = Horizon(date, observer, eq.ra, eq.dec, "normal");
  return { alt: hor.altitude, az: hor.azimuth, ra: eq.ra, dec: eq.dec };
}

export function quickLook(id: PlanetId, date: Date, observer: Observer): QuickLook {
  const p = profile(id);
  const illum = Illumination(p.body, date);
  const elong = Elongation(p.body, date);
  const pos = altitudeOf(p.body, date, observer);
  const gc = vFrom(illum.gc);
  const toEarth = scale(gc, -1);
  const toSun = scale(vFrom(illum.hc), -1);
  const axis = RotationAxis(p.body, date);
  const north = vFrom(axis.north);
  return {
    id,
    name: p.name,
    altitudeDeg: pos.alt,
    azimuthDeg: pos.az,
    magnitude: illum.mag,
    elongationDeg: elong.elongation,
    phaseFraction: illum.phase_fraction,
    phaseAngleDeg: illum.phase_angle,
    above: pos.alt > 0,
    label: viewingLabel(illum.mag, elong.elongation),
    sunAngle: sunAngleOnSky(toEarth, toSun),
    subLatDeg: subEarthLatitude(north, toEarth),
  };
}

function searchSafe(fn: () => Date | null): Date | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

export function nightTimes(id: PlanetId, date: Date, observer: Observer): { rise: Date | null; transit: Date | null; set: Date | null; best: Date | null } {
  const body = profile(id).body;
  const rise = searchSafe(() => SearchRiseSet(body, observer, +1, date, 2)?.date ?? null);
  const set = searchSafe(() => SearchRiseSet(body, observer, -1, date, 2)?.date ?? null);
  const transit = searchSafe(() => SearchHourAngle(body, observer, 0, date, +1).time.date);
  const best = bestViewingTime(body, date, observer);
  return { rise, transit, set, best };
}

function bestViewingTime(body: Body, date: Date, observer: Observer): Date | null {
  try {
    const dusk = searchSafe(() => SearchAltitude(Body.Sun, observer, -1, new Date(date.getTime() - 18 * 3600000), 2, -8)?.date ?? null);
    const start = dusk ?? date;
    if (start.getTime() < date.getTime() - 14 * 3600000) {
      const next = searchSafe(() => SearchAltitude(Body.Sun, observer, -1, date, 2, -8)?.date ?? null);
      if (next) return scanBest(body, next, observer);
    }
    return scanBest(body, start.getTime() < date.getTime() ? date : start, observer);
  } catch {
    return null;
  }
}

function scanBest(body: Body, start: Date, observer: Observer): Date | null {
  let best: { t: number; score: number } | null = null;
  for (let i = 0; i <= 36; i++) {
    const t = new Date(start.getTime() + i * 30 * 60 * 1000);
    const sun = altitudeOf(Body.Sun, t, observer).alt;
    if (sun > -8) continue;
    const alt = altitudeOf(body, t, observer).alt;
    if (alt < 5) continue;
    const score = alt + Math.min(12, -sun) * 0.15;
    if (!best || score > best.score) best = { t: t.getTime(), score };
  }
  return best ? new Date(best.t) : null;
}

function upcomingElongation(id: PlanetId, date: Date): { days: number; deg: number; kind: "eastern" | "western" } | null {
  if (id !== "mercury" && id !== "venus") return null;
  try {
    const ev = SearchMaxElongation(profile(id).body, date);
    const days = (ev.time.date.getTime() - date.getTime()) / 86400000;
    if (!Number.isFinite(days)) return null;
    const kind = ev.visibility === "morning" ? "western" : "eastern";
    return { days, deg: ev.elongation, kind };
  } catch {
    return null;
  }
}

function upcomingOpposition(id: PlanetId, date: Date): number | null {
  const p = profile(id);
  if (p.kind !== "outer") return null;
  try {
    const t = SearchRelativeLongitude(p.body, 0, date);
    const days = (t.date.getTime() - date.getTime()) / 86400000;
    return Number.isFinite(days) ? days : null;
  } catch {
    return null;
  }
}

const LIGHT_KM_S = 299792.458;

export function lightTimeSeconds(distanceKm: number): number {
  return distanceKm / LIGHT_KM_S;
}

export function formatLightTime(seconds: number): string {
  const s = Math.max(0, seconds);
  if (s < 90) return `${s.toFixed(1)} s`;
  const minutes = Math.floor(s / 60);
  const rem = Math.round(s - minutes * 60);
  if (minutes < 90) return `${minutes}m ${rem}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function planetSnapshot(
  id: PlanetId,
  date: Date,
  observer: Observer,
  opts: { events?: boolean; night?: boolean } = {},
): PlanetSnapshot {
  const p = profile(id);
  const look = quickLook(id, date, observer);
  const illum = Illumination(p.body, date);
  const gc = vFrom(illum.gc);
  const toEarth = scale(gc, -1);
  const toSun = scale(vFrom(illum.hc), -1);
  const axis = RotationAxis(p.body, date);
  const north = vFrom(axis.north);
  const pos = altitudeOf(p.body, date, observer);
  const sunAlt = altitudeOf(Body.Sun, date, observer).alt;
  const distAu = illum.geo_dist;
  const distKm = distAu * AU_KM;
  const ang = (2 * Math.atan(p.radiusKm / distKm) * 180 * 3600) / Math.PI;
  const times = opts.night
    ? nightTimes(id, date, observer)
    : { rise: null, transit: null, set: null, best: null };
  const elong = Elongation(p.body, date);

  let subLon = iauSubEarthLongitude(id, date, norm(toEarth));
  let grsLon: number | null = null;
  let grsTransit: Date | null = null;
  let moons: MoonSample[] = [];
  let moonEvent: MoonEvent | null = null;
  if (id === "jupiter") {
    grsLon = grsSystemIILongitude(date);
    const cm = jupiterCentralMeridianII(date);
    // Turn the real map so the Great Red Spot faces Earth when System II matches it.
    subLon = norm360(cm - grsLon + JUPITER_GRS_TEXTURE_LON);
    grsTransit = nextGrsTransit(date);
    moons = galileanMoons(date, north, toEarth, toSun);
    if (opts.events) moonEvent = nextJupiterEvent(date);
  } else if (id === "saturn") {
    moons = saturnMoons(date, north, toEarth);
  } else if (id === "mars" || id === "mercury") {
    subLon = norm360(subLon + CENTERED_MAP_OFFSET);
    if (id === "mars") moons = marsMoons(date, north, toEarth);
  } else if (id === "venus") {
    // Cloud deck superrotates in about 4.2 days, retrograde relative to the stars.
    const cloud = ((julianDay(date) - 2451545.0) * -360) / 4.2;
    subLon = norm360(subLon + cloud);
  }

  const ring = id === "saturn" ? saturnRingTilt(date) : null;
  const ringSpan = id === "saturn" ? (2 * Math.atan(SATURN_RING_OUTER_KM / distKm) * 180 * 3600) / Math.PI : null;
  const gel = opts.night ? upcomingElongation(id, date) : null;
  const opp = opts.night ? upcomingOpposition(id, date) : null;

  return {
    ...look,
    date,
    distanceAu: distAu,
    distanceKm: distKm,
    minAu: p.minAu,
    maxAu: p.maxAu,
    angularDiameterArcsec: ang,
    illuminationPct: illum.phase_fraction * 100,
    raHours: pos.ra,
    decDeg: pos.dec,
    visibility: elong.visibility,
    north,
    toEarth,
    toSun,
    subLonDeg: subLon,
    grsLon,
    grsTransit,
    ringTiltDeg: ring ? ring.deg : null,
    ringFace: ring ? ring.face : null,
    ringSpanArcsec: ringSpan,
    moons,
    moonEvent,
    daysToOpposition: opp,
    daysToMaxElongation: gel ? gel.days : null,
    maxElongationDeg: gel ? gel.deg : null,
    maxElongationKind: gel ? gel.kind : null,
    sunAltitudeDeg: sunAlt,
    rise: times.rise,
    transit: times.transit,
    set: times.set,
    best: times.best,
    badge: visibilityBadge(look.magnitude, look.elongationDeg, look.altitudeDeg),
  };
}

/** East/west offset, in planet radii, of a System II feature `deltaLon` degrees ahead of the central meridian. */
export function jupiterFeatureEast(date: Date, deltaLon: number, latDeg = -22): number {
  const illum = Illumination(Body.Jupiter, date);
  const toEarth = norm(scale(vFrom(illum.gc), -1));
  const north = vFrom(RotationAxis(Body.Jupiter, date).north);
  const cm = jupiterCentralMeridianII(date);
  const basis = planetBasis(north, toEarth, cm);
  const point = surfacePoint(basis, latDeg, norm360(cm + deltaLon));
  const axes = skyAxes(north, toEarth);
  return dot(point, axes.east);
}

export function bestPlanetTonight(date: Date, observer: Observer): PlanetId {
  try {
    return pickBestPlanetTonight(date, observer);
  } catch {
    return "jupiter";
  }
}

function pickBestPlanetTonight(date: Date, observer: Observer): PlanetId {
  const dusk = searchSafe(() => SearchAltitude(Body.Sun, observer, -1, new Date(date.getTime() - 6 * 3600000), 1.5, -8)?.date ?? null);
  let start = dusk ?? date;
  if (start.getTime() < date.getTime() - 2 * 3600000) {
    const next = searchSafe(() => SearchAltitude(Body.Sun, observer, -1, date, 1.5, -8)?.date ?? null);
    if (next) start = next;
  }
  const samples: Date[] = [];
  for (let i = 0; i <= 20; i++) samples.push(new Date(start.getTime() + i * 30 * 60 * 1000));
  const sunAlt = samples.map((t) => altitudeOf(Body.Sun, t, observer).alt);

  let best: { id: PlanetId; score: number } | null = null;
  for (const p of PLANETS) {
    const mid = samples[Math.min(8, samples.length - 1)] ?? start;
    const illum = Illumination(p.body, mid);
    const elong = Elongation(p.body, mid).elongation;
    if (elong < 18 || illum.mag > 5.5) continue;
    let maxAlt = -90;
    samples.forEach((t, i) => {
      if ((sunAlt[i] ?? 0) > -6) return;
      const alt = altitudeOf(p.body, t, observer).alt;
      if (alt > maxAlt) maxAlt = alt;
    });
    if (maxAlt < 8) continue;
    const height = Math.max(0, Math.min(maxAlt, 55));
    const bright = Math.max(0, 4 - illum.mag) * 6;
    const score = height + bright;
    if (!best || score > best.score) best = { id: p.id as PlanetId, score };
  }
  return best?.id ?? "jupiter";
}

export function compass(azimuthDeg: number): string {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const i = Math.round(norm360(azimuthDeg) / 22.5) % 16;
  return dirs[i] ?? "N";
}

export function formatAlt(altitudeDeg: number): string {
  const r = Math.round(altitudeDeg);
  if (r < 0) return `−${Math.abs(r)}°`;
  return `${r}°`;
}

export function formatMag(m: number): string {
  const abs = Math.abs(m).toFixed(1);
  return m < 0 ? `−${abs}` : Number(m).toFixed(1);
}

export function formatWhen(date: Date | null, timeZone: string): { local: string; ut: string } | null {
  if (!date || Number.isNaN(date.getTime())) return null;
  const zone = (() => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
      return timeZone;
    } catch {
      return "UTC";
    }
  })();
  const local = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
  const ut = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return { local, ut: `${ut} UT` };
}

export function timezoneFor(lon: number, fromWeather?: string | null): string {
  if (fromWeather) return fromWeather;
  if (!Number.isFinite(lon)) return "UTC";
  const etc = -Math.round(lon / 15);
  if (etc === 0) return "Etc/GMT";
  const clamped = Math.max(-12, Math.min(12, etc));
  return `Etc/GMT${clamped >= 0 ? "+" : ""}${clamped}`;
}

/** Texture longitude that should face Earth so the Great Red Spot is on the central meridian. */
export function renderedSubLongitude(snap: Pick<PlanetSnapshot, "id" | "subLonDeg" | "grsLon">, date: Date): number {
  if (snap.id !== "jupiter" || snap.grsLon == null) return snap.subLonDeg;
  const cm = jupiterCentralMeridianII(date);
  return norm360(cm - snap.grsLon + JUPITER_GRS_TEXTURE_LON);
}
