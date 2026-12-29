/** Sky Finder math: compass deltas, W3C device pointing, smoothing, and lock-on. */

export const LOCK_ON_DEG = 5;
export const HEADING_SMOOTH = 0.22;
export const ALTITUDE_SMOOTH = 0.22;

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface Pointing {
  headingDeg: number;
  altitudeDeg: number;
}

export interface OrientationSample {
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute?: boolean;
  webkitCompassHeading?: number | null;
}

export type TurnCue = { kind: "aligned" } | { kind: "left" | "right"; degrees: number };
export type TiltCue = { kind: "on-target" } | { kind: "up" | "down"; degrees: number };

export function norm360(deg: number): number {
  const x = deg % 360;
  return x < 0 ? x + 360 : x;
}

/** Signed shortest turn from `fromDeg` to `toDeg`, in (−180, 180]. Positive is clockwise / right. */
export function shortestAngleDelta(fromDeg: number, toDeg: number): number {
  let delta = norm360(toDeg) - norm360(fromDeg);
  if (delta > 180) delta -= 360;
  if (delta <= -180) delta += 360;
  return delta;
}

export function turnCue(headingDeg: number, targetAzimuthDeg: number, alignedWithin = LOCK_ON_DEG): TurnCue {
  const delta = shortestAngleDelta(headingDeg, targetAzimuthDeg);
  const rounded = Math.round(Math.abs(delta));
  if (Math.abs(delta) <= alignedWithin) return { kind: "aligned" };
  return { kind: delta > 0 ? "right" : "left", degrees: rounded };
}

export function formatTurnCue(cue: TurnCue): string {
  if (cue.kind === "aligned") return "Aligned";
  return cue.kind === "right" ? `Turn right ${cue.degrees}°` : `Turn left ${cue.degrees}°`;
}

export function tiltCue(pointingAltDeg: number, targetAltDeg: number, onTargetWithin = LOCK_ON_DEG): TiltCue {
  const delta = targetAltDeg - pointingAltDeg;
  const rounded = Math.round(Math.abs(delta));
  if (Math.abs(delta) <= onTargetWithin) return { kind: "on-target" };
  return { kind: delta > 0 ? "up" : "down", degrees: rounded };
}

export function formatTiltCue(cue: TiltCue): string {
  if (cue.kind === "on-target") return "On target";
  return cue.kind === "up" ? `Tilt up ${cue.degrees}°` : `Tilt down ${cue.degrees}°`;
}

export function isLockedOn(
  headingDeg: number,
  pointingAltDeg: number,
  targetAzimuthDeg: number,
  targetAltDeg: number,
  threshold = LOCK_ON_DEG,
): boolean {
  if (!(targetAltDeg >= 0)) return false;
  return (
    Math.abs(shortestAngleDelta(headingDeg, targetAzimuthDeg)) <= threshold &&
    Math.abs(pointingAltDeg - targetAltDeg) <= threshold
  );
}

/** Compass heading from W3C alpha: 0° = north, 90° = east, adjusted for screen rotation. */
export function compassHeadingFromAlpha(alphaDeg: number, screenAngleDeg = 0): number {
  return norm360(360 - alphaDeg - screenAngleDeg);
}

/**
 * Earth-frame alpha for the W3C rotation matrix.
 * iOS `webkitCompassHeading` is already 0° = N, 90° = E, so alpha = 360 − heading.
 */
export function earthAlphaDeg(sample: OrientationSample): number | null {
  const compass = sample.webkitCompassHeading;
  if (typeof compass === "number" && Number.isFinite(compass) && compass >= 0) {
    return norm360(360 - compass);
  }
  if (sample.alpha == null || !Number.isFinite(sample.alpha)) return null;
  return norm360(sample.alpha);
}

/**
 * W3C DeviceOrientation Z-X'-Y'' rotation matrix, row-major 3×3.
 * Maps device coordinates into the local East-North-Up frame.
 */
export function rotationMatrix(alphaDeg: number, betaDeg: number, gammaDeg: number): number[] {
  const x = betaDeg * DEG;
  const y = gammaDeg * DEG;
  const z = alphaDeg * DEG;
  const cX = Math.cos(x);
  const cY = Math.cos(y);
  const cZ = Math.cos(z);
  const sX = Math.sin(x);
  const sY = Math.sin(y);
  const sZ = Math.sin(z);
  return [
    cZ * cY - sZ * sX * sY,
    -cX * sZ,
    cY * sZ * sX + cZ * sY,
    cY * sZ + cZ * sX * sY,
    cZ * cX,
    sZ * sY - cZ * cY * sX,
    -cX * sY,
    sX,
    cX * cY,
  ];
}

function applyMatrix(m: number[], v: [number, number, number]): [number, number, number] {
  return [
    m[0]! * v[0] + m[1]! * v[1] + m[2]! * v[2],
    m[3]! * v[0] + m[4]! * v[1] + m[5]! * v[2],
    m[6]! * v[0] + m[7]! * v[1] + m[8]! * v[2],
  ];
}

/**
 * Pointing of the rear camera, device vector (0, 0, −1).
 * Upright at the horizon is 0°, tilted toward zenith is positive, nadir is −90°.
 */
export function pointingFromOrientation(
  alphaDeg: number,
  betaDeg: number,
  gammaDeg: number,
  screenAngleDeg = 0,
): Pointing {
  const matrix = rotationMatrix(alphaDeg, betaDeg, gammaDeg);
  let [east, north, up] = applyMatrix(matrix, [0, 0, -1]);
  if (screenAngleDeg) {
    const turned = rotateEnu(east, north, screenAngleDeg);
    east = turned.east;
    north = turned.north;
  }
  const altitudeDeg = Math.asin(Math.max(-1, Math.min(1, up))) * RAD;
  const horiz = Math.hypot(east, north);
  const headingDeg =
    horiz < 1e-6 ? compassHeadingFromAlpha(alphaDeg, screenAngleDeg) : norm360(Math.atan2(east, north) * RAD);
  return { headingDeg, altitudeDeg };
}

function rotateEnu(east: number, north: number, screenAngleDeg: number): { east: number; north: number } {
  const a = screenAngleDeg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { east: east * c - north * s, north: east * s + north * c };
}

export function pointingFromSample(sample: OrientationSample, screenAngleDeg = 0): Pointing | null {
  if (sample.beta == null || sample.gamma == null) return null;
  if (!Number.isFinite(sample.beta) || !Number.isFinite(sample.gamma)) return null;
  const alpha = earthAlphaDeg(sample);
  if (alpha == null) return null;
  return pointingFromOrientation(alpha, sample.beta, sample.gamma, screenAngleDeg);
}

export function smoothAngle(previousDeg: number | null, nextDeg: number, factor = HEADING_SMOOTH): number {
  if (previousDeg == null || !Number.isFinite(previousDeg)) return norm360(nextDeg);
  return norm360(previousDeg + shortestAngleDelta(previousDeg, nextDeg) * factor);
}

export function smoothLinear(previous: number | null, next: number, factor = ALTITUDE_SMOOTH): number {
  if (previous == null || !Number.isFinite(previous)) return next;
  return previous + (next - previous) * factor;
}

export function formatSignedAlt(altitudeDeg: number): string {
  const rounded = Math.round(altitudeDeg);
  if (rounded > 0) return `+${rounded}°`;
  if (rounded < 0) return `−${Math.abs(rounded)}°`;
  return "0°";
}

export function orientationPermissionNeeded(): boolean {
  const ctor = globalThis.DeviceOrientationEvent as
    | (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> })
    | undefined;
  return typeof ctor?.requestPermission === "function";
}

export function sensorsCapable(): boolean {
  return typeof globalThis.DeviceOrientationEvent !== "undefined";
}

/** Must run inside a user-gesture handler on iOS Safari. */
export async function requestOrientationPermission(): Promise<boolean> {
  const ctor = globalThis.DeviceOrientationEvent as
    | (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<PermissionState | string> })
    | undefined;
  if (typeof ctor?.requestPermission !== "function") return sensorsCapable();
  try {
    const result = await ctor.requestPermission();
    return result === "granted";
  } catch {
    return false;
  }
}

export function readScreenAngle(): number {
  const screenAngle = globalThis.screen?.orientation?.angle;
  if (typeof screenAngle === "number" && Number.isFinite(screenAngle)) return screenAngle;
  const legacy = (globalThis as { orientation?: number }).orientation;
  return typeof legacy === "number" && Number.isFinite(legacy) ? legacy : 0;
}

export function sampleFromEvent(event: DeviceOrientationEvent): OrientationSample {
  const webkit = (event as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
  return {
    alpha: event.alpha,
    beta: event.beta,
    gamma: event.gamma,
    absolute: event.absolute,
    webkitCompassHeading: typeof webkit === "number" ? webkit : null,
  };
}

export function isUsableOrientationEvent(event: DeviceOrientationEvent, fromAbsoluteChannel: boolean): boolean {
  const sample = sampleFromEvent(event);
  if (sample.beta == null || sample.gamma == null) return false;
  if (typeof sample.webkitCompassHeading === "number" && sample.webkitCompassHeading >= 0) return true;
  if (fromAbsoluteChannel) return sample.alpha != null;
  return event.absolute === true && sample.alpha != null;
}
