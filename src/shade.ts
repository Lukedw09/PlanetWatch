import type { ViewId } from "./ephemeris";

/**
 * Residual nightside brightness on the 2D compass and icons, as an sRGB multiplier.
 * Low enough that a crescent's dark limb stays a silhouette, not a gray disk.
 */
export const NIGHT_FLOOR = 0.018;

/**
 * Residual nightside fill in the 3D shader, in linear light.
 * ACES + sRGB lift a 0.05 linear floor into a washed-out night face; this stays a dark-limb hint.
 */
export const SHADER_NIGHT_FLOOR = 0.008;

/**
 * Scale from terminator-shade units into linear light that matches the directional sun
 * on a MeshStandardMaterial (intensity 3.7, Lambert BRDF 1/π).
 */
export const TWILIGHT_FILL = 3.7 / Math.PI;

/** Smallest twilight width accepted by {@link terminatorShade}. */
export const MIN_TWILIGHT_BAND = 0.02;

/**
 * Width of the twilight band in N·L units.
 * Venus's cloud deck scatters a few degrees past the geometric terminator.
 * Airless Mercury stays tight. The value is continuous — never a flat gray shelf.
 */
export function terminatorSoftness(id: ViewId): number {
  switch (id) {
    case "venus":
      return 0.2;
    case "mercury":
      return 0.05;
    case "mars":
      return 0.11;
    case "jupiter":
    case "saturn":
      return 0.16;
    case "uranus":
    case "neptune":
      return 0.15;
    case "earth":
      return 0.18;
    default:
      return 0.14;
  }
}

/**
 * Smooth illumination in 0..1 from the cosine of the incidence angle (`mu` = N·L).
 * The day side follows a Lambertian cosine. Past the geometric terminator (mu = 0)
 * light falls off continuously through an atmospheric twilight band of width `softness`.
 * There is no constant gray step and no hard clip to black.
 */
export function terminatorShade(mu: number, softness: number): number {
  const floor = NIGHT_FLOOR;
  const band = Math.max(MIN_TWILIGHT_BAND, softness);
  const t = (mu + band) / (1 + band);
  if (t <= 0) {
    const tail = Math.exp((mu + band) / (band * 1.35));
    return floor * (0.35 + 0.65 * tail);
  }
  const x = Math.min(1, t);
  const lit = 0.5 - 0.5 * Math.cos(Math.PI * x);
  return floor + (1 - floor) * lit;
}

/** Phase angle in radians from the illuminated fraction. 0 is full, π is new. */
export function phaseAngleFromFraction(fraction: number): number {
  const c = Math.max(-1, Math.min(1, fraction * 2 - 1));
  return Math.acos(c);
}

/**
 * N·L for a point on the unit disk.
 * `right`/`down` are in units of the disk radius (positive right and down).
 * `facing` is the viewer-facing component of the normal (positive out of the screen).
 * `sunAngle` is radians from celestial north toward east, matching the ephemeris.
 */
export function lambertMu(
  right: number,
  down: number,
  facing: number,
  phaseAngleRad: number,
  sunAngleRad: number,
): number {
  const sunX = -Math.sin(sunAngleRad);
  const sunY = -Math.cos(sunAngleRad);
  const rot = Math.atan2(sunY, sunX);
  const rc = Math.cos(-rot);
  const rs = Math.sin(-rot);
  const xr = right * rc - down * rs;
  return xr * Math.sin(phaseAngleRad) + facing * Math.cos(phaseAngleRad);
}
