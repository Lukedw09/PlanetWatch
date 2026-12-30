import {
  AstroTime,
  Body,
  Ecliptic,
  Elongation,
  Equator,
  GeoVector,
  HelioVector,
  Horizon,
  Illumination,
  JupiterMoons,
  Observer,
  RotationAxis,
  Search,
  SearchAltitude,
  SearchHourAngle,
  SearchMaxElongation,
  SearchRelativeLongitude,
  SearchRiseSet,
  SunPosition,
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
  /** Polar radius, km. Equals `radiusKm` when the globe is treated as spherical. */
  polarRadiusKm: number;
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
  polarRadiusKm: 6356.8,
  minAu: EARTH_SUN_MIN_AU,
  maxAu: EARTH_SUN_MAX_AU,
  kind: "inner",
  refArcsec: 1800,
  color: "#6aa6e0",
};

export const PLANETS: readonly (PlanetProfile & { id: PlanetId })[] = [
  { id: "mercury", name: "Mercury", body: Body.Mercury, radiusKm: 2439.7, polarRadiusKm: 2439.7, minAu: 0.46, maxAu: 1.48, kind: "inner", refArcsec: 8, color: "#c5c1b8" },
  { id: "venus", name: "Venus", body: Body.Venus, radiusKm: 6051.8, polarRadiusKm: 6051.8, minAu: 0.26, maxAu: 1.74, kind: "inner", refArcsec: 25, color: "#f3e2b8" },
  { id: "mars", name: "Mars", body: Body.Mars, radiusKm: 3396.2, polarRadiusKm: 3376.2, minAu: 0.36, maxAu: 2.7, kind: "outer", refArcsec: 12, color: "#c4633a" },
  { id: "jupiter", name: "Jupiter", body: Body.Jupiter, radiusKm: 71492, polarRadiusKm: 66854, minAu: 3.9, maxAu: 6.5, kind: "outer", refArcsec: 42, color: "#d8b48a" },
  { id: "saturn", name: "Saturn", body: Body.Saturn, radiusKm: 60268, polarRadiusKm: 54364, minAu: 7.9, maxAu: 11.2, kind: "outer", refArcsec: 18, color: "#e6d2a2" },
  { id: "uranus", name: "Uranus", body: Body.Uranus, radiusKm: 25559, polarRadiusKm: 24973, minAu: 17.0, maxAu: 21.2, kind: "outer", refArcsec: 3.7, color: "#c5ece8" },
  { id: "neptune", name: "Neptune", body: Body.Neptune, radiusKm: 24764, polarRadiusKm: 24341, minAu: 28.7, maxAu: 31.4, kind: "outer", refArcsec: 2.3, color: "#3d6fbf" },
] as const;

export function isPlanetId(id: string): id is PlanetId {
  return PLANETS.some((planet) => planet.id === id);
}

export function isEarthView(id: string): id is "earth" {
  return id === "earth";
}

export const SATURN_RING_OUTER_KM = 136775;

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
  /** Moon center is inside the apparent disk and farther than the planet. */
  occulted: boolean;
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

/** IAU body frame: north pole, prime meridian, and east, from RotationAxis. */
export function planetBodyAxes(id: ViewId, date: Date): { north: Vec3; prime: Vec3; east: Vec3 } {
  const axis = RotationAxis(profile(id).body, date);
  const ra = axis.ra * 15 * (Math.PI / 180);
  const dec = axis.dec * (Math.PI / 180);
  const spin = axis.spin * (Math.PI / 180);
  const north = norm({
    x: Math.cos(dec) * Math.cos(ra),
    y: Math.cos(dec) * Math.sin(ra),
    z: Math.sin(dec),
  });
  const node = { x: -Math.sin(ra), y: Math.cos(ra), z: 0 };
  const prime = norm(rodrigues(node, north, spin));
  const east = norm(cross(north, prime));
  return { north, prime, east };
}

/**
 * IAU sub-Earth longitude (degrees) from RotationAxis spin.
 * Used to turn Mars, Mercury, and the ice giants. Jupiter uses System II instead.
 */
export function iauSubEarthLongitude(id: ViewId, date: Date, toEarth: Vec3): number {
  const { prime, east } = planetBodyAxes(id, date);
  const lon = Math.atan2(dot(toEarth, east), dot(toEarth, prime));
  return norm360((lon * 180) / Math.PI);
}

/**
 * Subsolar point on a planet's surface, from its pole and prime meridian.
 * The surface normal at that point is the direction toward the Sun.
 */
export function planetSubsolarSurface(
  id: ViewId,
  date: Date,
  toSun: Vec3,
): { latDeg: number; lonDeg: number; direction: Vec3 } {
  const { north, prime, east } = planetBodyAxes(id, date);
  const sun = norm(toSun);
  const latDeg = (Math.asin(clamp(dot(sun, north), -1, 1)) * 180) / Math.PI;
  const lonDeg = (Math.atan2(dot(sun, east), dot(sun, prime)) * 180) / Math.PI;
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cl = Math.cos(lat);
  const direction = norm(
    add(add(scale(prime, cl * Math.cos(lon)), scale(east, cl * Math.sin(lon))), scale(north, Math.sin(lat))),
  );
  return { latDeg, lonDeg, direction };
}

const GALILEAN = [
  { key: "io" as const, name: "Io", color: "#e2a33a", radiusKm: 1821.6 },
  { key: "europa" as const, name: "Europa", color: "#f4f7fb", radiusKm: 1560.8 },
  { key: "ganymede" as const, name: "Ganymede", color: "#b7a48a", radiusKm: 2634.1 },
  { key: "callisto" as const, name: "Callisto", color: "#6e655c", radiusKm: 2410.3 },
];

/** Stretch the polar axis so an oblate spheroid becomes a sphere of equatorial radius. */
function stretchPolar(v: Vec3, north: Vec3, eqKm: number, polKm: number): Vec3 {
  const pole = norm(north);
  const stretch = eqKm / polKm;
  return add(v, scale(pole, dot(v, pole) * (stretch - 1)));
}

function unstretchPolar(v: Vec3, north: Vec3, eqKm: number, polKm: number): Vec3 {
  const pole = norm(north);
  const stretch = eqKm / polKm;
  return sub(v, scale(pole, dot(v, pole) * (1 - 1 / stretch)));
}

/**
 * Apparent disk of an oblate planet.
 * Sky north follows the projected pole, so the north semi-axis shrinks toward the pole
 * and opens to the equatorial radius when the pole faces Earth.
 */
export function insideApparentDisk(
  eastAu: number,
  northAu: number,
  north: Vec3,
  toEarth: Vec3,
  eqKm: number,
  polKm: number,
): boolean {
  const eq = eqKm / AU_KM;
  const sinB = clamp(dot(norm(north), norm(toEarth)), -1, 1);
  const cosB = Math.sqrt(Math.max(0, 1 - sinB * sinB));
  const northSemi = Math.hypot((polKm / AU_KM) * cosB, eq * sinB) || eq;
  return (eastAu / eq) ** 2 + (northAu / northSemi) ** 2 < 1;
}

function shadowPoint(moon: Vec3, toSun: Vec3, north: Vec3, eqKm: number, polKm: number): Vec3 | null {
  const eq = eqKm / AU_KM;
  const L = norm(scale(toSun, -1));
  const m2 = stretchPolar(moon, north, eqKm, polKm);
  const dir = sub(stretchPolar(add(moon, L), north, eqKm, polKm), m2);
  const a = dot(dir, dir);
  const b = 2 * dot(m2, dir);
  const c = dot(m2, m2) - eq * eq;
  const disc = b * b - 4 * a * c;
  if (disc < 0 || a < 1e-18) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t2 = (-b + s) / (2 * a);
  const t = t1 > 1e-8 ? t1 : t2;
  if (t <= 0) return null;
  return unstretchPolar(add(m2, scale(dir, t)), north, eqKm, polKm);
}

function moonSample(
  name: string,
  color: string,
  radiusKm: number,
  position: Vec3,
  north: Vec3,
  toEarth: Vec3,
  toSun: Vec3 | null,
  eqKm: number,
  polKm: number,
): MoonSample {
  const axes = skyAxes(north, toEarth);
  const sky = projectSky(position, axes);
  const inside = insideApparentDisk(sky.east, sky.north, north, toEarth, eqKm, polKm);
  const shadow = toSun ? shadowPoint(position, toSun, north, eqKm, polKm) : null;
  let shadowOnDisk = false;
  if (shadow) {
    const ss = projectSky(shadow, axes);
    shadowOnDisk = insideApparentDisk(ss.east, ss.north, north, toEarth, eqKm, polKm) && ss.front > 0;
  }
  return {
    name,
    color,
    radiusKm,
    position,
    eastAu: sky.east,
    northAu: sky.north,
    frontAu: sky.front,
    onDisk: inside && sky.front > 0,
    occulted: inside && sky.front < 0,
    shadowOnDisk,
    shadow: shadow ?? undefined,
  };
}

export function galileanMoons(date: Date, north: Vec3, toEarth: Vec3, toSun: Vec3): MoonSample[] {
  const lightDays = (lengthOf(toEarth) * 499.0047838) / 86400;
  const when = new Date(date.getTime() - lightDays * 86400000);
  const moons = JupiterMoons(when);
  const p = profile("jupiter");
  return GALILEAN.map((g) => {
    const sv = moons[g.key];
    const position = { x: sv.x, y: sv.y, z: sv.z };
    return moonSample(g.name, g.color, g.radiusKm, position, north, toEarth, toSun, p.radiusKm, p.polarRadiusKm);
  });
}

/**
 * Mean elements fitted to JPL Horizons planet-centered ICRF states
 * (Saturn: sat441l; Mars: MAR099) from 2026-10-01 through 2027-04-01.
 * Epoch is 2026-12-30 00:00 UT. Angles are radians in the planet's equator,
 * with +X along the node of that equator on the ICRF equator.
 * Phobos was fitted from hourly states; the others from 6-hour states.
 */
const MOON_EPOCH_MS = Date.UTC(2026, 11, 30);

interface MeanMoon {
  name: string;
  color: string;
  radiusKm: number;
  aKm: number;
  e: number;
  i: number;
  L0: number;
  n: number;
  raan0: number;
  nraan: number;
  argp0: number;
  nargp: number;
}

const SATURN_MOONS: readonly MeanMoon[] = [
  { name: "Tethys", color: "#f7f4ee", radiusKm: 531, aKm: 294975.6279, e: 0.001028556806, i: 0.0190442499, L0: 303.2798278, n: 3.328307205, raan0: 1.906437581, nraan: -0.00345483201, argp0: 301.3735101, nargp: 3.331762065 },
  { name: "Dione", color: "#e7e2d8", radiusKm: 561, aKm: 377651.1248, e: 0.002225436386, i: 0.0005185589535, L0: 206.7465895, n: 2.295717378, raan0: -2.968273483, nraan: -0.001295068684, argp0: 2.299111512, nargp: 0.002813083428 },
  { name: "Rhea", color: "#d4cdc2", radiusKm: 764, aKm: 527235.0307, e: 0.001059060443, i: 0.005316632771, L0: 129.7871709, n: 1.390853681, raan0: 1.416688101, nraan: -0.0005139195072, argp0: 2.250856727, nargp: 0.0006340325037 },
  { name: "Titan", color: "#e2a84a", radiusKm: 2575, aKm: 1222235.985, e: 0.02872665444, i: 0.007067830167, L0: 33.60261094, n: 0.3940423849, raan0: -1.910428721, nraan: -2.676626702e-5, argp0: -0.5657691102, nargp: 5.399592328e-5 },
];

const MARS_MOONS: readonly MeanMoon[] = [
  { name: "Phobos", color: "#4a433c", radiusKm: 11.1, aKm: 9378.543619, e: 0.01504808319, i: 0.01893869556, L0: 1770.844190, n: 19.70206134, raan0: -2.913352807, nraan: -0.007542553717, argp0: 2.852443357, nargp: 0.01513714953 },
  { name: "Deimos", color: "#8a8074", radiusKm: 6.2, aKm: 23458.95676, e: 0.0002962857478, i: 0.04664994979, L0: 443.5318768, n: 4.977014877, raan0: -2.247065464, nraan: -0.0002451729049, argp0: -2.657552203, nargp: 0.0005033382235 },
];

function keplerPosition(moon: MeanMoon, days: number, north: Vec3): Vec3 {
  const pole = norm(north);
  let node = cross({ x: 0, y: 0, z: 1 }, pole);
  if (lengthOf(node) < 1e-8) node = { x: 1, y: 0, z: 0 };
  const X = norm(node);
  const Y = norm(cross(pole, X));
  const L = moon.L0 + moon.n * days;
  const raan = moon.raan0 + moon.nraan * days;
  const argp = moon.argp0 + moon.nargp * days;
  let M = L - raan - argp;
  M = ((M + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  let E = M;
  for (let i = 0; i < 12; i++) {
    E -= (E - moon.e * Math.sin(E) - M) / (1 - moon.e * Math.cos(E));
  }
  const xo = moon.aKm * (Math.cos(E) - moon.e);
  const yo = moon.aKm * Math.sqrt(Math.max(0, 1 - moon.e * moon.e)) * Math.sin(E);
  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosI = Math.cos(moon.i);
  const sinI = Math.sin(moon.i);
  const cosW = Math.cos(argp);
  const sinW = Math.sin(argp);
  const x1 = cosW * xo - sinW * yo;
  const y1 = sinW * xo + cosW * yo;
  const x = cosO * x1 - sinO * cosI * y1;
  const y = sinO * x1 + cosO * cosI * y1;
  const z = sinI * y1;
  const km = add(add(scale(X, x), scale(Y, y)), scale(pole, z));
  return scale(km, 1 / AU_KM);
}

function propagateMoons(
  moons: readonly MeanMoon[],
  date: Date,
  north: Vec3,
  toEarth: Vec3,
  toSun: Vec3 | null,
  eqKm: number,
  polKm: number,
): MoonSample[] {
  const lightDays = (lengthOf(toEarth) * 499.0047838) / 86400;
  const when = new Date(date.getTime() - lightDays * 86400000);
  const days = (when.getTime() - MOON_EPOCH_MS) / 86400000;
  return moons.map((moon) =>
    moonSample(moon.name, moon.color, moon.radiusKm, keplerPosition(moon, days, north), north, toEarth, toSun, eqKm, polKm),
  );
}

/** Phobos and Deimos from mean elements fitted to JPL Horizons MAR099. */
export function marsMoons(date: Date, north: Vec3, toEarth: Vec3, toSun: Vec3 | null = null): MoonSample[] {
  const p = profile("mars");
  return propagateMoons(MARS_MOONS, date, north, toEarth, toSun, p.radiusKm, p.polarRadiusKm);
}

/** Tethys, Dione, Rhea, and Titan from mean elements fitted to JPL Horizons sat441l. */
export function saturnMoons(date: Date, north: Vec3, toEarth: Vec3, toSun: Vec3 | null = null): MoonSample[] {
  const p = profile("saturn");
  return propagateMoons(SATURN_MOONS, date, north, toEarth, toSun, p.radiusKm, p.polarRadiusKm);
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

/** Signed geocentric ecliptic-longitude offset from opposition, degrees. */
function oppositionOffset(body: Body, date: Date): number {
  const lon = Ecliptic(GeoVector(body, date, true)).elon;
  const sun = SunPosition(date).elon;
  let d = lon - sun - 180;
  d = ((d % 360) + 540) % 360 - 180;
  return d;
}

/**
 * Geocentric opposition: the planet's apparent ecliptic longitude is 180° from the Sun.
 * Heliocentric SearchRelativeLongitude is typically about 10 minutes off this instant.
 */
function solarLongitudeOffset(body: Body, date: Date): number {
  const lon = Ecliptic(GeoVector(body, date, true)).elon;
  const sun = SunPosition(date).elon;
  let d = lon - sun;
  d = ((d % 360) + 540) % 360 - 180;
  return d;
}

/**
 * Geocentric conjunction with the Sun: apparent ecliptic longitudes match.
 * `farSide` selects superior conjunction for Mercury and Venus, or solar conjunction
 * for an outer planet. Otherwise the search returns inferior conjunction.
 */
export function searchGeocentricConjunction(body: Body, start: Date, farSide: boolean): Date {
  const guess = SearchRelativeLongitude(body, farSide ? 180 : 0, new Date(start.getTime() - 2 * 86400000)).date;
  const t1 = new AstroTime(new Date(guess.getTime() - 2 * 86400000));
  const t2 = new AstroTime(new Date(guess.getTime() + 2 * 86400000));
  const found = Search((t) => solarLongitudeOffset(body, t.date), t1, t2);
  if (!found) throw new Error(`No conjunction for ${body}`);
  if (found.date.getTime() + 1000 < start.getTime()) {
    return searchGeocentricConjunction(body, new Date(found.date.getTime() + 2 * 86400000), farSide);
  }
  return found.date;
}

export function searchGeocentricOpposition(body: Body, start: Date): Date {
  const guess = SearchRelativeLongitude(body, 0, new Date(start.getTime() - 2 * 86400000)).date;
  const t1 = new AstroTime(new Date(guess.getTime() - 2 * 86400000));
  const t2 = new AstroTime(new Date(guess.getTime() + 2 * 86400000));
  const found = Search((t) => oppositionOffset(body, t.date), t1, t2);
  if (!found) throw new Error(`No opposition for ${body}`);
  if (found.date.getTime() + 1000 < start.getTime()) {
    return searchGeocentricOpposition(body, new Date(found.date.getTime() + 2 * 86400000));
  }
  return found.date;
}

function upcomingOpposition(id: PlanetId, date: Date): number | null {
  const p = profile(id);
  if (p.kind !== "outer") return null;
  try {
    const t = searchGeocentricOpposition(p.body, date);
    const days = (t.getTime() - date.getTime()) / 86400000;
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
    moons = saturnMoons(date, north, toEarth, toSun);
  } else if (id === "mars" || id === "mercury") {
    subLon = norm360(subLon + CENTERED_MAP_OFFSET);
    if (id === "mars") moons = marsMoons(date, north, toEarth, toSun);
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
