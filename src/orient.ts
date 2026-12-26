import { HourAngle, ObserverVector, type Observer } from "astronomy-engine";
import {
  cross,
  dot,
  lengthOf,
  norm,
  profile,
  scale,
  sub,
  vFrom,
  type PlanetId,
  type Vec3,
} from "./ephemeris";

/** Same outer radius the Saturn ring mesh uses in the 3D stage. */
export const SATURN_RING_OUTER = 2.34;

export type ViewPreset = "sky" | "north" | "sct" | "mirror";

export const VIEW_STORAGE_KEY = "planetwatch.view";

export const DEFAULT_VIEW: ViewPreset = "sky";

export const VIEW_PRESETS: readonly {
  id: ViewPreset;
  label: string;
}[] = [
  { id: "sky", label: "Sky (Zenith up)" },
  { id: "north", label: "Celestial North Up" },
  { id: "sct", label: "SCT camera (180°)" },
  { id: "mirror", label: "SCT + diagonal (mirror)" },
];

/** Closed View pill label. The active preset stays in the open menu and aria-label. */
export const VIEW_PILL = "View";

const CELESTIAL_NORTH: Vec3 = { x: 0, y: 0, z: 1 };

export function isViewPreset(value: unknown): value is ViewPreset {
  return value === "sky" || value === "north" || value === "sct" || value === "mirror";
}

export function viewPill(): string {
  return VIEW_PILL;
}

export function viewOrientationLabel(preset: ViewPreset): string {
  const label = VIEW_PRESETS.find((row) => row.id === preset)?.label ?? VIEW_PRESETS[0]!.label;
  return `View orientation: ${label}`;
}

export function readStoredView(storage: Pick<Storage, "getItem"> | null): ViewPreset {
  if (!storage) return DEFAULT_VIEW;
  try {
    const raw = storage.getItem(VIEW_STORAGE_KEY);
    return isViewPreset(raw) ? raw : DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

export function writeStoredView(storage: Pick<Storage, "setItem">, preset: ViewPreset): boolean {
  try {
    storage.setItem(VIEW_STORAGE_KEY, preset);
    return true;
  } catch {
    return false;
  }
}

/** Hour angle in (−12, 12], negative before transit. astronomy-engine returns [0, 24). */
export function signedHourAngleHours(hourAngle: number): number {
  let ha = hourAngle % 24;
  if (ha < 0) ha += 24;
  return ha > 12 ? ha - 24 : ha;
}

/**
 * Parallactic angle q, radians.
 * q = atan2(sin H, tan φ cos δ − sin δ cos H).
 * Zero at meridian transit due south; negative while rising in the east;
 * positive while setting in the west.
 */
export function parallacticAngle(latDeg: number, decDeg: number, hourAngleHours: number): number {
  const phi = (latDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const ha = (signedHourAngleHours(hourAngleHours) * 15 * Math.PI) / 180;
  return Math.atan2(Math.sin(ha), Math.tan(phi) * Math.cos(dec) - Math.sin(dec) * Math.cos(ha));
}

export function planetParallacticAngle(
  id: PlanetId,
  date: Date,
  observer: Observer,
  decDeg: number,
): number {
  const ha = HourAngle(profile(id).body, date, observer);
  return parallacticAngle(observer.latitude, decDeg, ha);
}

/** Local zenith in the same J2000 equatorial frame as the planet vectors. */
export function zenithDirection(date: Date, observer: Observer): Vec3 {
  return norm(vFrom(ObserverVector(date, observer, false)));
}

/** Project `dir` onto the sky plane perpendicular to the Earth-facing view axis. */
export function projectOnSky(dir: Vec3, toEarth: Vec3): Vec3 {
  const view = norm(toEarth);
  const projected = sub(dir, scale(view, dot(dir, view)));
  if (lengthOf(projected) < 1e-8) {
    const fallback = sub(CELESTIAL_NORTH, scale(view, dot(CELESTIAL_NORTH, view)));
    if (lengthOf(fallback) < 1e-8) return { x: 1, y: 0, z: 0 };
    return norm(fallback);
  }
  return norm(projected);
}

/**
 * Position angle of `dir` on the sky, radians from celestial north toward east.
 * Matches `poleAngle` in diagrams.ts.
 */
export function skyPositionAngle(dir: Vec3, toEarth: Vec3): number {
  const front = norm(toEarth);
  const cel = projectOnSky(CELESTIAL_NORTH, front);
  const point = projectOnSky(dir, front);
  const east = scale(norm(cross(cel, front)), -1);
  return Math.atan2(dot(point, east), dot(point, cel));
}

export function viewMirror(preset: ViewPreset): boolean {
  return preset === "mirror";
}

/** World-space camera up for a preset, already projected onto the sky plane. */
export function cameraUp(
  preset: ViewPreset,
  toEarth: Vec3,
  zenith: Vec3,
  planetNorth: Vec3,
): Vec3 {
  if (preset === "north") {
    if (Math.abs(dot(norm(toEarth), CELESTIAL_NORTH)) > 0.999999) {
      return projectOnSky(planetNorth, toEarth);
    }
    return projectOnSky(CELESTIAL_NORTH, toEarth);
  }
  const zenithUp = projectOnSky(zenith, toEarth);
  if (preset === "sct") return scale(zenithUp, -1);
  return zenithUp;
}

/** Angle of the planet pole from screen-up toward screen-east, after the view roll. */
export function screenPoleAngle(north: Vec3, toEarth: Vec3, up: Vec3): number {
  const front = norm(toEarth);
  const screenUp = projectOnSky(up, front);
  const pole = projectOnSky(north, front);
  const east = scale(norm(cross(screenUp, front)), -1);
  return Math.atan2(dot(pole, east), dot(pole, screenUp));
}

/**
 * Shrink Saturn so the rings stay in frame after the disk is rolled by the view.
 * `poleScreenRad` is the pole angle on screen, not necessarily celestial north.
 */
export function saturnFitBodyPx(
  bodyPx: number,
  cssW: number,
  cssH: number,
  mode: "desktop" | "mobile",
  poleScreenRad: number,
  subLatDeg: number,
): number {
  const opening = Math.abs(Math.sin((subLatDeg * Math.PI) / 180));
  const outer = SATURN_RING_OUTER + 0.12;
  const vertNeed = Math.max(1.15, outer * Math.abs(Math.sin(poleScreenRad)) * (0.25 + opening));
  const horizNeed = Math.max(1.15, outer * Math.abs(Math.cos(poleScreenRad)));
  const halfH = cssH / 2 / bodyPx;
  const fitW = mode === "mobile" ? cssH : cssW;
  const halfW = fitW / 2 / bodyPx;
  const fit = Math.min(halfH / vertNeed, halfW / horizNeed);
  return fit < 1 ? bodyPx * fit * 0.96 : bodyPx;
}

/** Mirror mode flips the canvas; labels keep un-mirrored text at the mirrored X. */
export function moonLabelX(lx: number, cssW: number, mirror: boolean): number {
  return mirror ? cssW - lx : lx;
}

export function moonLabelPads(
  mode: "desktop" | "mobile",
  mirror: boolean,
): { leftPad: number; rightPad: number } {
  const leftPad = mode === "mobile" ? 8 : 390;
  const rightPad = mode === "mobile" ? 8 : 310;
  return mirror ? { leftPad: rightPad, rightPad: leftPad } : { leftPad, rightPad };
}
