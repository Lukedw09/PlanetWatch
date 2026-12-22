import type { PlanetId } from "./ephemeris";

/**
 * Width of the twilight band in N·L units.
 * Venus's cloud deck scatters light far past the geometric terminator.
 * Airless Mercury stays tight. The value is continuous — never a flat gray shelf.
 */
export function terminatorSoftness(id: PlanetId): number {
  switch (id) {
    case "venus":
      return 0.82;
    case "mercury":
      return 0.07;
    case "mars":
      return 0.16;
    case "jupiter":
    case "saturn":
      return 0.2;
    case "uranus":
    case "neptune":
      return 0.22;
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
  const floor = 0.05;
  const band = Math.max(0.08, softness);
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
