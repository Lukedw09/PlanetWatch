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

export type ViewPreset = "sky" | "north";

/** Older saved presets that now map onto Sky plus roll or mirror. */
type LegacyViewPreset = "sct" | "mirror";

export const VIEW_STORAGE_KEY = "planetwatch.view";

export const DEFAULT_VIEW: ViewPreset = "sky";

export const DEFAULT_ROLL_DEG = 0;
export const ROLL_MIN_DEG = -180;
export const ROLL_MAX_DEG = 180;

/** Preset plus the extra camera roll and left-right mirror layered on top of it. */
export interface ViewAdjust {
  preset: ViewPreset;
  rollDeg: number;
  mirror: boolean;
}

export const DEFAULT_VIEW_ADJUST: ViewAdjust = {
  preset: DEFAULT_VIEW,
  rollDeg: DEFAULT_ROLL_DEG,
  mirror: false,
};

export const VIEW_PRESETS: readonly {
  id: ViewPreset;
  label: string;
}[] = [
  { id: "sky", label: "Sky (Zenith up)" },
  { id: "north", label: "Celestial North Up" },
];

/** Closed View pill label. The active preset stays in the open menu and aria-label. */
export const VIEW_PILL = "View";

const CELESTIAL_NORTH: Vec3 = { x: 0, y: 0, z: 1 };

export function isViewPreset(value: unknown): value is ViewPreset {
  return value === "sky" || value === "north";
}

function isLegacyViewPreset(value: unknown): value is LegacyViewPreset {
  return value === "sct" || value === "mirror";
}

export function viewPill(): string {
  return VIEW_PILL;
}

export function viewOrientationLabel(preset: ViewPreset): string {
  const label = VIEW_PRESETS.find((row) => row.id === preset)?.label ?? VIEW_PRESETS[0]!.label;
  return `View orientation: ${label}`;
}

export function viewAdjustLabel(view: ViewAdjust): string {
  const base = viewOrientationLabel(view.preset);
  const bits: string[] = [];
  if (view.rollDeg !== 0) bits.push(`roll ${formatRollDeg(view.rollDeg)}`);
  if (view.mirror) bits.push("mirrored");
  return bits.length ? `${base}, ${bits.join(", ")}` : base;
}

/** Clamp and snap a roll angle onto the −180°…+180° slider, wrapping past the ends. */
export function wrapRollDeg(deg: number): number {
  if (!Number.isFinite(deg)) return DEFAULT_ROLL_DEG;
  let x = Math.round(deg);
  while (x > ROLL_MAX_DEG) x -= 360;
  while (x < ROLL_MIN_DEG) x += 360;
  return x;
}

export function formatRollDeg(deg: number): string {
  const roll = wrapRollDeg(deg);
  if (roll === 0) return "0°";
  return roll > 0 ? `+${roll}°` : `${roll}°`;
}

/** Opposite roll, used by the one-tap 180° flip. +180° and −180° are the same pose. */
export function flipRollDeg(deg: number): number {
  const rolled = wrapRollDeg(wrapRollDeg(deg) + 180);
  return rolled === -180 ? 180 : rolled;
}

/** Selecting a reference frame restores that frame with no extra roll or mirror. */
export function viewFromPreset(preset: ViewPreset): ViewAdjust {
  return { preset, rollDeg: DEFAULT_ROLL_DEG, mirror: false };
}

/** Reset keeps the current reference frame and clears roll and mirror. */
export function resetViewAdjust(view: ViewAdjust): ViewAdjust {
  return { preset: view.preset, rollDeg: DEFAULT_ROLL_DEG, mirror: false };
}

function migrateLegacyPreset(preset: LegacyViewPreset, rollDeg: number, mirror: boolean | undefined): ViewAdjust {
  if (preset === "sct") {
    return {
      preset: "sky",
      rollDeg: wrapRollDeg(rollDeg + 180),
      mirror: mirror ?? false,
    };
  }
  return {
    preset: "sky",
    rollDeg,
    mirror: mirror ?? true,
  };
}

export function normalizeViewAdjust(value: unknown): ViewAdjust {
  if (value === "sct" || value === "mirror") {
    return migrateLegacyPreset(value, DEFAULT_ROLL_DEG, undefined);
  }
  if (isViewPreset(value)) return viewFromPreset(value);
  if (!value || typeof value !== "object") return { ...DEFAULT_VIEW_ADJUST };
  const row = value as { preset?: unknown; rollDeg?: unknown; mirror?: unknown };
  const rollDeg = typeof row.rollDeg === "number" ? wrapRollDeg(row.rollDeg) : DEFAULT_ROLL_DEG;
  const mirror = typeof row.mirror === "boolean" ? row.mirror : undefined;
  if (isLegacyViewPreset(row.preset)) return migrateLegacyPreset(row.preset, rollDeg, mirror);
  const preset = isViewPreset(row.preset) ? row.preset : DEFAULT_VIEW;
  return { preset, rollDeg, mirror: mirror ?? false };
}

export function readStoredViewAdjust(storage: Pick<Storage, "getItem"> | null): ViewAdjust {
  if (!storage) return { ...DEFAULT_VIEW_ADJUST };
  try {
    const raw = storage.getItem(VIEW_STORAGE_KEY);
    if (raw == null || raw === "") return { ...DEFAULT_VIEW_ADJUST };
    if (isViewPreset(raw) || isLegacyViewPreset(raw)) return normalizeViewAdjust(raw);
    try {
      return normalizeViewAdjust(JSON.parse(raw) as unknown);
    } catch {
      return { ...DEFAULT_VIEW_ADJUST };
    }
  } catch {
    return { ...DEFAULT_VIEW_ADJUST };
  }
}

export function readStoredView(storage: Pick<Storage, "getItem"> | null): ViewPreset {
  return readStoredViewAdjust(storage).preset;
}

export function writeStoredViewAdjust(storage: Pick<Storage, "setItem">, view: ViewAdjust): boolean {
  try {
    storage.setItem(VIEW_STORAGE_KEY, JSON.stringify(normalizeViewAdjust(view)));
    return true;
  } catch {
    return false;
  }
}

export function writeStoredView(storage: Pick<Storage, "setItem">, preset: ViewPreset): boolean {
  return writeStoredViewAdjust(storage, viewFromPreset(preset));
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

/** World-space camera up for a reference frame, already projected onto the sky plane. */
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
  return projectOnSky(zenith, toEarth);
}

/** Rotate `v` around `axis` by `rad` radians, right-hand rule. */
export function rotateAroundAxis(v: Vec3, axis: Vec3, rad: number): Vec3 {
  const k = norm(axis);
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const kv = cross(k, v);
  const kd = dot(k, v);
  return {
    x: v.x * c + kv.x * s + k.x * kd * (1 - c),
    y: v.y * c + kv.y * s + k.y * kd * (1 - c),
    z: v.z * c + kv.z * s + k.z * kd * (1 - c),
  };
}

/**
 * Camera up after the preset, then the extra roll.
 * Positive roll turns the up vector around the Earth-facing axis.
 */
export function viewCameraUp(
  view: ViewAdjust,
  toEarth: Vec3,
  zenith: Vec3,
  planetNorth: Vec3,
): Vec3 {
  const base = cameraUp(view.preset, toEarth, zenith, planetNorth);
  const roll = wrapRollDeg(view.rollDeg);
  if (roll === 0) return base;
  return rotateAroundAxis(base, toEarth, (roll * Math.PI) / 180);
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
