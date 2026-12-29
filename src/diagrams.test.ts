import { describe, expect, it } from "vitest";
import { DEFAULT_LOCATION, makeObserver, planetSnapshot } from "./ephemeris";
import { diskOverlay, poleAngle, poleScreen } from "./diagrams";
import { cameraUp, screenPoleAngle, viewCameraUp, zenithDirection } from "./orient";

const LA = makeObserver(DEFAULT_LOCATION);
const WHEN = new Date("2026-12-22T12:00:00Z");

function hypot(x: number, y: number): number {
  return Math.hypot(x, y);
}

describe("celestial compass overlays", () => {
  it("tilts a planet equator perpendicular to poleScreen(pa) instead of staying horizontal", () => {
    const snap = planetSnapshot("mars", WHEN, LA);
    const pa = poleAngle(snap.north, snap.toEarth);
    expect(Math.abs(pa)).toBeGreaterThan((5 * Math.PI) / 180);
    const pole = poleScreen(pa);
    const overlay = diskOverlay(snap.north, snap.toEarth, snap.toSun);
    const visible = overlay.equator.filter((p) => p.front > 0.015);
    expect(visible.length).toBeGreaterThan(8);
    const limb = [...visible].sort((a, b) => hypot(b.x, b.y) - hypot(a.x, a.y));
    const a = limb[0]!;
    const b = limb.find((p) => hypot(p.x - a.x, p.y - a.y) > 0.8) ?? limb[limb.length - 1]!;
    const chordX = b.x - a.x;
    const chordY = b.y - a.y;
    const chordLen = hypot(chordX, chordY) || 1;
    expect(Math.abs((chordX * pole.x + chordY * pole.y) / chordLen)).toBeLessThan(0.08);
    expect(Math.abs(a.y)).toBeGreaterThan(0.08);
    expect(Math.abs(b.y)).toBeGreaterThan(0.08);
  });

  it("runs the central N-S meridian through the sub-Earth point and along poleScreen(pa)", () => {
    const snap = planetSnapshot("mars", WHEN, LA);
    const pa = poleAngle(snap.north, snap.toEarth);
    const pole = poleScreen(pa);
    const overlay = diskOverlay(snap.north, snap.toEarth, snap.toSun);
    const nearest = overlay.meridian
      .slice()
      .sort((a, b) => hypot(a.x, a.y) - hypot(b.x, b.y))[0]!;
    expect(hypot(nearest.x, nearest.y)).toBeLessThan(0.04);
    expect(nearest.front).toBeGreaterThan(0.9);

    const northPole = overlay.meridian[overlay.meridian.length - 1]!;
    const poleLen = hypot(northPole.x, northPole.y) || 1;
    expect(northPole.x / poleLen).toBeCloseTo(pole.x, 2);
    expect(northPole.y / poleLen).toBeCloseTo(pole.y, 2);
    expect(northPole.x * pole.x + northPole.y * pole.y).toBeGreaterThan(0);
  });

  it("projects the sub-solar point in the celestial sky frame of snap.sunAngle", () => {
    for (const id of ["mars", "venus"] as const) {
      const snap = planetSnapshot(id, WHEN, LA);
      const overlay = diskOverlay(snap.north, snap.toEarth, snap.toSun);
      const sunX = -Math.sin(snap.sunAngle);
      const sunY = -Math.cos(snap.sunAngle);
      const radius = hypot(overlay.subSolar.x, overlay.subSolar.y);
      expect(radius).toBeGreaterThan(0.2);
      expect(overlay.subSolar.x / radius).toBeCloseTo(sunX, 5);
      expect(overlay.subSolar.y / radius).toBeCloseTo(sunY, 5);
      const lit = overlay.subSolar.x * sunX + overlay.subSolar.y * sunY;
      expect(lit).toBeGreaterThan(0.2);
    }
  });

  it("rolls the compass overlay with the same camera-up as the globe", () => {
    const snap = planetSnapshot("jupiter", WHEN, LA);
    const zenith = zenithDirection(WHEN, LA);
    const up = viewCameraUp({ preset: "sky", rollDeg: 90, mirror: false }, snap.toEarth, zenith, snap.north);
    const overlay = diskOverlay(snap.north, snap.toEarth, snap.toSun, up);
    const globePa = screenPoleAngle(snap.north, snap.toEarth, up);
    const pole = poleScreen(globePa);
    expect(overlay.pole.x).toBeCloseTo(pole.x, 6);
    expect(overlay.pole.y).toBeCloseTo(pole.y, 6);
    const skyUp = cameraUp("sky", snap.toEarth, zenith, snap.north);
    const celestial = diskOverlay(snap.north, snap.toEarth, snap.toSun);
    const rolled = diskOverlay(snap.north, snap.toEarth, snap.toSun, skyUp);
    expect(Math.hypot(rolled.pole.x - celestial.pole.x, rolled.pole.y - celestial.pole.y)).toBeGreaterThan(0.01);
  });

  it("keeps a pole-on fallback meridian defined when the pole faces Earth", () => {
    const north = { x: 1, y: 0, z: 0 };
    const toEarth = { x: 1, y: 0, z: 0 };
    const overlay = diskOverlay(north, toEarth, { x: 0, y: 0, z: 1 });
    expect(overlay.meridian.length).toBeGreaterThan(8);
    expect(overlay.meridian.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });
});
