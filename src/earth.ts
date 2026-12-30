import {
  ApsisKind,
  Body,
  Equator,
  HelioDistance,
  HelioVector,
  Horizon,
  MakeTime,
  NextPlanetApsis,
  RotateVector,
  Rotation_ECT_EQJ,
  RotationAxis,
  SearchHourAngle,
  SearchPlanetApsis,
  SearchRiseSet,
  SiderealTime,
  Vector,
  e_tilt,
  type Observer,
} from "astronomy-engine";
import {
  AU_KM,
  CENTERED_MAP_OFFSET,
  EARTH_PROFILE,
  add,
  cross,
  dot,
  isPlanetId,
  lengthOf,
  makeObserver,
  norm,
  norm360,
  rodrigues,
  scale,
  sub,
  vFrom,
  type Location,
  type PlanetId,
  type PlanetSnapshot,
  type Vec3,
} from "./ephemeris";

export const EARTH_HIT_RADIUS_PX = 24;
export const EARTH_DOUBLE_MS = 360;
export const EARTH_WIGGLE_MS = 320;

export interface EarthFixedAxes {
  north: Vec3;
  /** Prime meridian (Greenwich) in EQJ. */
  prime: Vec3;
  /** 90° east of Greenwich, in the equator. */
  east: Vec3;
}

export interface SubsolarPoint {
  latDeg: number;
  lonDeg: number;
}

export interface EarthApsis {
  kind: "perihelion" | "aphelion";
  time: Date;
  days: number;
  distAu: number;
}

export interface EarthLive {
  sunDistanceAu: number;
  sunDistanceKm: number;
  subsolar: SubsolarPoint;
  observerLatDeg: number;
  observerLonDeg: number;
  observerDir: Vec3;
  solarAltitudeDeg: number;
  dayLengthHours: number | null;
  axialTiltDeg: number;
  /** Ecliptic north in EQJ; the Earth camera uses this as screen-up. */
  eclipticNorth: Vec3;
  /** Positive when the north pole leans toward the Sun, degrees. */
  axisLeanDeg: number;
  gmstHours: number;
  nextApsis: EarthApsis | null;
  sunrise: Date | null;
  solarNoon: Date | null;
  sunset: Date | null;
}

export interface EarthSnapshot extends PlanetSnapshot {
  id: "earth";
  earth: EarthLive;
}

export interface EarthWiggle {
  x: number;
  y: number;
  rot: number;
  scale: number;
}

export interface EarthTapMemory {
  at: number;
  x: number;
  y: number;
}

const IDLE_WIGGLE: EarthWiggle = { x: 0, y: 0, rot: 0, scale: 1 };

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function searchSafe(fn: () => Date | null): Date | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

/** Earth body frame from IAU RotationAxis, which tracks GMST / GAST for the prime meridian. */
export function earthFixedAxes(date: Date): EarthFixedAxes {
  const axis = RotationAxis(Body.Earth, date);
  const north = norm(vFrom(axis.north));
  const ra = axis.ra * 15 * (Math.PI / 180);
  const spin = axis.spin * (Math.PI / 180);
  const node = { x: -Math.sin(ra), y: Math.cos(ra), z: 0 };
  const prime = norm(rodrigues(node, north, spin));
  const east = norm(cross(north, prime));
  return { north, prime, east };
}

/** Geographic latitude/longitude to a unit vector in the J2000 equatorial frame. */
export function geographicToEqj(date: Date, latDeg: number, lonDeg: number): Vec3 {
  const { north, prime, east } = earthFixedAxes(date);
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cl = Math.cos(lat);
  return norm(
    add(add(scale(prime, cl * Math.cos(lon)), scale(east, cl * Math.sin(lon))), scale(north, Math.sin(lat))),
  );
}

export function eqjToGeographic(date: Date, dir: Vec3): SubsolarPoint {
  const { north, prime, east } = earthFixedAxes(date);
  const unit = norm(dir);
  const latDeg = (Math.asin(clamp(dot(unit, north), -1, 1)) * 180) / Math.PI;
  const lonDeg = (Math.atan2(dot(unit, east), dot(unit, prime)) * 180) / Math.PI;
  return { latDeg, lonDeg };
}

/** Direction from Earth toward the Sun, EQJ. */
export function earthToSun(date: Date): Vec3 {
  return norm(scale(vFrom(HelioVector(Body.Earth, date)), -1));
}

export function subsolarPoint(date: Date): SubsolarPoint {
  return eqjToGeographic(date, earthToSun(date));
}

export function earthSunDistanceAu(date: Date): number {
  return HelioDistance(Body.Earth, date);
}

/**
 * Greenwich sidereal time in hours from astronomy-engine.
 * The globe itself is oriented with RotationAxis, which tracks the same spin.
 */
export function earthGmstHours(date: Date): number {
  return SiderealTime(date);
}

/**
 * Texture longitude facing `toCamera`.
 * Solar System Scope maps put geographic 0° at the image center, so the left
 * edge (texture longitude 0) is geographic 180°.
 */
export function earthTextureSubLon(date: Date, toCamera: Vec3): number {
  const geo = eqjToGeographic(date, toCamera);
  return norm360(geo.lonDeg + CENTERED_MAP_OFFSET);
}

/**
 * Screen coordinates for a geographic point.
 * `up` is camera screen-up (ecliptic north on the Earth view).
 */
export function earthFrontScreen(
  date: Date,
  latDeg: number,
  lonDeg: number,
  toCamera: Vec3,
  up: Vec3,
): { x: number; y: number; front: number } {
  const point = geographicToEqj(date, latDeg, lonDeg);
  const front = norm(toCamera);
  const pole = norm(up);
  let east = cross(pole, front);
  if (lengthOf(east) < 1e-8) east = cross({ x: 0, y: 0, z: 1 }, front);
  east = norm(east);
  const screenUp = norm(cross(front, east));
  return {
    x: dot(point, east),
    y: dot(point, screenUp),
    front: dot(point, front),
  };
}

/**
 * Texture UV for a geographic point on the Solar System Scope Earth map.
 * Longitude 0° is the image center; the left edge is 180°.
 */
export function earthTextureUv(latDeg: number, lonDeg: number): { u: number; v: number } {
  const u = ((((lonDeg + 180) % 360) + 360) % 360) / 360;
  const v = (90 - Math.max(-90, Math.min(90, latDeg))) / 180;
  return { u, v };
}

/**
 * Mesh-local point for a geographic coordinate, matching Three.js sphere UVs
 * and the Earth texture. This is the same space the globe mesh uses.
 */
export function earthMeshLocal(latDeg: number, lonDeg: number): Vec3 {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const cl = Math.cos(lat);
  return {
    x: cl * Math.cos(lon),
    y: Math.sin(lat),
    z: -cl * Math.sin(lon),
  };
}

/** Recover geographic coordinates from a mesh-local Earth point. */
export function earthMeshLocalToGeo(local: Vec3): SubsolarPoint {
  const r = lengthOf(local) || 1;
  const x = local.x / r;
  const y = local.y / r;
  const z = local.z / r;
  const latDeg = (Math.asin(clamp(y, -1, 1)) * 180) / Math.PI;
  let u = Math.atan2(z, -x) / (Math.PI * 2);
  if (u < 0) u += 1;
  let lonDeg = u * 360 - 180;
  if (lonDeg > 180) lonDeg -= 360;
  return { latDeg, lonDeg };
}

/** True obliquity of the ecliptic, degrees, from astronomy-engine. */
export function earthObliquityDeg(date: Date): number {
  return e_tilt(MakeTime(date)).tobl;
}

/** Ecliptic north pole in the J2000 equatorial frame. */
export function eclipticNorthEqj(date: Date): Vec3 {
  const time = MakeTime(date);
  return norm(vFrom(RotateVector(Rotation_ECT_EQJ(time), new Vector(0, 0, 1, time))));
}

/**
 * How far the north pole leans toward the Sun, degrees.
 * Positive near the June solstice; negative near the December solstice.
 */
export function earthAxisLeanDeg(date: Date): number {
  const lean = clamp(dot(earthNorth(date), earthToSun(date)), -1, 1);
  return (Math.asin(lean) * 180) / Math.PI;
}

/**
 * Side angle from the Earth–Sun line, in the ecliptic plane.
 * Wide enough that the terminator and the axis lean both read, while local
 * noon still places the observer well inside the disk rather than on the limb.
 */
export const EARTH_CAMERA_SIDE_DEG = 32;

/** Keep the camera off the poles so the axis lean and both limbs stay readable. */
export const EARTH_CAMERA_ELEVATION_MAX_DEG = 72;

function earthCameraAzimuth(date: Date, sunDir?: Vec3): Vec3 {
  const north = eclipticNorthEqj(date);
  const sun = norm(sunDir ?? earthToSun(date));
  let sunEq = sub(sun, scale(north, dot(sun, north)));
  if (lengthOf(sunEq) < 1e-8) sunEq = sub({ x: 1, y: 0, z: 0 }, scale(north, north.x));
  return norm(sunEq);
}

/**
 * Camera elevation above the ecliptic, degrees.
 * Solves for the tilt that puts the observer's latitude on the disk center,
 * then clamps so the poles and axis lean stay readable.
 * Northern observers look down from above the ecliptic; southern observers
 * look up from below. The result is continuous in latitude.
 */
function earthCameraSide(date: Date, sunDir?: Vec3): Vec3 {
  const azimuth = earthCameraAzimuth(date, sunDir);
  return norm(rodrigues(azimuth, eclipticNorthEqj(date), (EARTH_CAMERA_SIDE_DEG * Math.PI) / 180));
}

export function earthCameraElevationDeg(date: Date, observerLatDeg: number, sunDir?: Vec3): number {
  const edge = earthCompassCameraDirection(date, sunDir);
  const leanDeg = (Math.asin(clamp(dot(edge, earthNorth(date)), -1, 1)) * 180) / Math.PI;
  return clamp(observerLatDeg - leanDeg, -EARTH_CAMERA_ELEVATION_MAX_DEG, EARTH_CAMERA_ELEVATION_MAX_DEG);
}

/** Edge-on compass camera: in the ecliptic plane, 32° off the Sun, elevation 0. */
export function earthCompassCameraDirection(date: Date, sunDir?: Vec3): Vec3 {
  return earthCameraSide(date, sunDir);
}

/**
 * Main-globe camera: 32° off the Earth–Sun line, then elevated to the
 * observer's latitude so the pin sits near the middle of the disk.
 * The camera stays locked to the Sun; Earth spins underneath it.
 */
export function earthCameraDirection(date: Date, observerLatDeg: number, sunDir?: Vec3): Vec3 {
  const side = earthCameraSide(date, sunDir);
  const eclipticNorth = eclipticNorthEqj(date);
  const elevation = (earthCameraElevationDeg(date, observerLatDeg, sunDir) * Math.PI) / 180;
  return norm(add(scale(side, Math.cos(elevation)), scale(eclipticNorth, Math.sin(elevation))));
}

/** Snapshot framed for the fixed edge-on compass, independent of main-camera elevation. */
export function earthCompassSnapshot(snap: EarthSnapshot): EarthSnapshot {
  const toEarth = earthCompassCameraDirection(snap.date, snap.toSun);
  const subLonDeg = earthTextureSubLon(snap.date, toEarth);
  const subLatDeg = (Math.asin(clamp(dot(norm(toEarth), snap.north), -1, 1)) * 180) / Math.PI;
  const phaseAngleDeg = (Math.acos(clamp(dot(norm(toEarth), norm(snap.toSun)), -1, 1)) * 180) / Math.PI;
  const phaseFraction = (1 + Math.cos((phaseAngleDeg * Math.PI) / 180)) / 2;
  return {
    ...snap,
    toEarth,
    subLonDeg,
    subLatDeg,
    phaseAngleDeg,
    phaseFraction,
    illuminationPct: phaseFraction * 100,
    sunAngle: sunAngleOnSky(toEarth, snap.toSun, snap.earth.eclipticNorth),
  };
}

/** Earth camera up: ecliptic north. View roll is ignored on this screen. */
export function earthViewUp(toCamera: Vec3, eclipticNorth: Vec3, _rollDeg = 0): Vec3 {
  const front = norm(toCamera);
  let up = sub(norm(eclipticNorth), scale(front, dot(norm(eclipticNorth), front)));
  if (lengthOf(up) < 1e-8) up = sub({ x: 0, y: 0, z: 1 }, scale(front, front.z));
  return norm(up);
}

function seasonName(date: Date, observerLatDeg: number): string {
  const month = date.getUTCMonth();
  const northern = observerLatDeg >= 0;
  const northSeason =
    month === 11 || month <= 1 ? "winter" : month <= 4 ? "spring" : month <= 7 ? "summer" : "autumn";
  if (northern) return `Northern ${northSeason}`;
  const southSeason =
    northSeason === "winter" ? "summer" : northSeason === "summer" ? "winter" : northSeason === "spring" ? "autumn" : "spring";
  return `Southern ${southSeason}`;
}

/** One quiet line: local season plus how the north pole leans relative to the Sun. */
export function earthSeasonCaption(date: Date, observerLatDeg: number): string {
  const lean = earthAxisLeanDeg(date);
  const tilt = Math.abs(lean);
  const season = seasonName(date, observerLatDeg);
  if (tilt < 1.5) return `${season} · N pole nearly side-on to the Sun`;
  const toward = lean >= 0 ? "toward" : "away from";
  return `${season} · N pole tilted ${tilt.toFixed(1)}° ${toward} the Sun`;
}

/** The telescope View pill is a sky-orientation control; Earth is a space view. */
export function showsViewPill(id: string): boolean {
  return id !== "earth";
}

export function nextEarthApsis(date: Date): EarthApsis | null {
  try {
    const first = SearchPlanetApsis(Body.Earth, date);
    const upcoming = first.time.date.getTime() >= date.getTime() - 1000 ? first : NextPlanetApsis(Body.Earth, first);
    const kind = upcoming.kind === ApsisKind.Pericenter ? "perihelion" : "aphelion";
    const days = (upcoming.time.date.getTime() - date.getTime()) / 86400000;
    if (!Number.isFinite(days)) return null;
    return { kind, time: upcoming.time.date, days, distAu: upcoming.dist_au };
  } catch {
    return null;
  }
}

function sunAltitude(date: Date, observer: Observer): number {
  const eq = Equator(Body.Sun, date, observer, true, true);
  return Horizon(date, observer, eq.ra, eq.dec, "normal").altitude;
}

function sunTimes(date: Date, observer: Observer): { sunrise: Date | null; solarNoon: Date | null; sunset: Date | null } {
  const sunrise = searchSafe(() => SearchRiseSet(Body.Sun, observer, +1, date, 2)?.date ?? null);
  const sunset = searchSafe(() => SearchRiseSet(Body.Sun, observer, -1, date, 2)?.date ?? null);
  const solarNoon = searchSafe(() => SearchHourAngle(Body.Sun, observer, 0, date, +1).time.date);
  return { sunrise, solarNoon, sunset };
}

/** Day length from the sunrise/sunset pair that brackets the current solar day, when both exist. */
export function solarDayLengthHours(date: Date, observer: Observer): number | null {
  const back = new Date(date.getTime() - 18 * 3600000);
  const rise = searchSafe(() => SearchRiseSet(Body.Sun, observer, +1, back, 2)?.date ?? null);
  if (!rise) return null;
  const set = searchSafe(() => SearchRiseSet(Body.Sun, observer, -1, rise, 1.2)?.date ?? null);
  if (!set) return null;
  const hours = (set.getTime() - rise.getTime()) / 3600000;
  return hours > 0 && hours < 24.5 ? hours : hours >= 24.5 ? 24 : hours <= 0 ? 0 : hours;
}

export function earthLive(date: Date, observer: Observer, location: Location): EarthLive {
  const sunDistanceAu = earthSunDistanceAu(date);
  const observerDir = geographicToEqj(date, location.lat, location.lon);
  const times = sunTimes(date, observer);
  return {
    sunDistanceAu,
    sunDistanceKm: sunDistanceAu * AU_KM,
    subsolar: subsolarPoint(date),
    observerLatDeg: location.lat,
    observerLonDeg: location.lon,
    observerDir,
    solarAltitudeDeg: sunAltitude(date, observer),
    dayLengthHours: solarDayLengthHours(date, observer),
    axialTiltDeg: earthObliquityDeg(date),
    eclipticNorth: eclipticNorthEqj(date),
    axisLeanDeg: earthAxisLeanDeg(date),
    gmstHours: earthGmstHours(date),
    nextApsis: nextEarthApsis(date),
    sunrise: times.sunrise,
    solarNoon: times.solarNoon,
    sunset: times.sunset,
  };
}

function sunAngleOnSky(toCamera: Vec3, toSun: Vec3, up: Vec3): number {
  const front = norm(toCamera);
  const pole = norm(up);
  const proj = sub(pole, scale(front, dot(pole, front)));
  const nProj = lengthOf(proj) < 1e-8 ? { x: 0, y: 0, z: 1 } : norm(proj);
  const west = norm(cross(nProj, front));
  const east = scale(west, -1);
  return Math.atan2(dot(toSun, east), dot(toSun, nProj));
}

export function earthSnapshot(
  date: Date,
  observer: Observer,
  location: Location,
  opts: { night?: boolean } = {},
): EarthSnapshot {
  const live = earthLive(date, observer, location);
  const north = earthFixedAxes(date).north;
  const toSun = earthToSun(date);
  const toEarth = earthCameraDirection(date, location.lat, toSun);
  const subLonDeg = earthTextureSubLon(date, toEarth);
  const subLatDeg = (Math.asin(clamp(dot(norm(toEarth), north), -1, 1)) * 180) / Math.PI;
  const night = opts.night ? sunTimes(date, observer) : { sunrise: null, solarNoon: null, sunset: null };
  return {
    id: "earth",
    name: "Earth",
    date,
    altitudeDeg: -90,
    azimuthDeg: 0,
    magnitude: -4,
    elongationDeg: 180,
    phaseFraction: 1,
    phaseAngleDeg: 0,
    above: false,
    label: "Naked eye",
    sunAngle: sunAngleOnSky(toEarth, toSun, live.eclipticNorth),
    subLatDeg,
    distanceAu: 0,
    distanceKm: 0,
    minAu: EARTH_PROFILE.minAu,
    maxAu: EARTH_PROFILE.maxAu,
    angularDiameterArcsec: 1800,
    illuminationPct: 100,
    raHours: 0,
    decDeg: 0,
    visibility: "underfoot",
    north,
    toEarth,
    toSun,
    subLonDeg,
    grsLon: null,
    grsTransit: null,
    ringTiltDeg: null,
    ringFace: null,
    ringSpanArcsec: null,
    moons: [],
    moonEvent: null,
    daysToOpposition: null,
    daysToMaxElongation: null,
    maxElongationDeg: null,
    maxElongationKind: null,
    sunAltitudeDeg: live.solarAltitudeDeg,
    rise: night.sunrise,
    transit: night.solarNoon,
    set: night.sunset,
    best: null,
    badge: "Standing on Earth",
    earth: live,
  };
}

export function isEarthSnapshot(snap: PlanetSnapshot): snap is EarthSnapshot {
  return snap.id === "earth" && "earth" in snap;
}

/** Fresh loads never restore Earth; fall back to a normal menu planet. */
export function landingPlanetId(stored: string | null | undefined, fallback: PlanetId = "jupiter"): PlanetId {
  if (stored && isPlanetId(stored)) return stored;
  return fallback;
}

export function persistablePlanetId(id: PlanetSnapshot["id"]): PlanetId {
  return id === "earth" ? "jupiter" : id;
}

export function hitEarthDot(
  earth: { x: number; y: number },
  x: number,
  y: number,
  radius = EARTH_HIT_RADIUS_PX,
): boolean {
  return Math.hypot(x - earth.x, y - earth.y) <= radius;
}

export function earthWiggle(elapsedMs: number, reducedMotion: boolean): EarthWiggle {
  if (reducedMotion || !(elapsedMs >= 0) || elapsedMs >= EARTH_WIGGLE_MS) return IDLE_WIGGLE;
  const t = elapsedMs / EARTH_WIGGLE_MS;
  const damp = (1 - t) * (1 - t);
  const osc = Math.sin(t * Math.PI * 6);
  return {
    x: osc * 2.6 * damp,
    y: Math.sin(t * Math.PI * 5) * 1.15 * damp,
    rot: osc * 0.2 * damp,
    scale: 1 + 0.07 * damp * Math.abs(osc),
  };
}

export function earthTapKind(
  previous: EarthTapMemory | null,
  now: number,
  x: number,
  y: number,
): "single" | "double" {
  if (
    previous &&
    now - previous.at <= EARTH_DOUBLE_MS &&
    Math.hypot(x - previous.x, y - previous.y) <= EARTH_HIT_RADIUS_PX
  ) {
    return "double";
  }
  return "single";
}

export function formatApsisCountdown(apsis: EarthApsis | null): string {
  if (!apsis) return "";
  const days = Math.max(0, apsis.days);
  const label = apsis.kind === "perihelion" ? "Perihelion" : "Aphelion";
  if (days < 1) {
    const hours = Math.max(1, Math.round(days * 24));
    return `${label} in ${hours} h`;
  }
  return `${label} in ${Math.round(days)} days`;
}

export function formatDayLength(hours: number | null): string {
  if (hours == null || !Number.isFinite(hours)) return "—";
  if (hours <= 0.02) return "0 h (polar night)";
  if (hours >= 23.98) return "24 h (midnight sun)";
  const whole = Math.floor(hours);
  const minutes = Math.round((hours - whole) * 60);
  if (minutes === 60) return `${whole + 1} h 00 min`;
  return `${whole} h ${String(minutes).padStart(2, "0")} min`;
}

export function formatSubsolarLat(latDeg: number): string {
  const sign = latDeg >= 0 ? "+" : "−";
  return `subsolar ${sign}${Math.abs(latDeg).toFixed(1)}°`;
}

export function observerPinLatLon(location: Location): { latDeg: number; lonDeg: number } {
  return { latDeg: location.lat, lonDeg: location.lon };
}

/** Observer used when a caller only has a Location. */
export function earthObserver(location: Location): Observer {
  return makeObserver(location);
}

export function earthNorth(date: Date): Vec3 {
  return earthFixedAxes(date).north;
}

export function tiltFromNorth(north: Vec3): number {
  const z = clamp(north.z, -1, 1);
  // EQJ z is celestial north; Earth's pole sits near it, offset by the obliquity.
  return (Math.acos(z) * 180) / Math.PI;
}
