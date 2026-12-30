import { describe, expect, it } from "vitest";
import { Body, HelioDistance, RotationAxis } from "astronomy-engine";
import {
  DEFAULT_LOCATION,
  PLANETS,
  makeObserver,
  planetSnapshot,
} from "../src/ephemeris";
import {
  EARTH_DOUBLE_MS,
  EARTH_HIT_RADIUS_PX,
  EARTH_WIGGLE_MS,
  earthCameraDirection,
  earthFrontScreen,
  earthSnapshot,
  earthSunDistanceAu,
  earthTapKind,
  earthTextureSubLon,
  earthWiggle,
  formatApsisCountdown,
  geographicToEqj,
  hitEarthDot,
  isEarthSnapshot,
  landingPlanetId,
  nextEarthApsis,
  observerPinLatLon,
  persistablePlanetId,
  subsolarPoint,
} from "../src/earth";
import { orbitDiagramLayout } from "../src/diagrams";
import { dot, lengthOf } from "../src/ephemeris";

const WHEN = new Date("2026-12-30T20:00:00Z");
const LA = makeObserver(DEFAULT_LOCATION);
const PERIHELION_SEASON = new Date("2026-01-04T12:00:00Z");
const APHELION_SEASON = new Date("2026-07-05T12:00:00Z");

describe("Earth Easter egg menu and persistence", () => {
  it("keeps Earth out of the seven-planet menu", () => {
    expect(PLANETS.map((planet) => planet.id)).toEqual([
      "mercury",
      "venus",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
    ]);
    expect(PLANETS.some((planet) => planet.id === ("earth" as never))).toBe(false);
  });

  it("never lands on Earth after a reload, even if storage says earth", () => {
    expect(landingPlanetId("earth")).toBe("jupiter");
    expect(landingPlanetId("earth", "saturn")).toBe("saturn");
    expect(landingPlanetId(null)).toBe("jupiter");
    expect(landingPlanetId("mars")).toBe("mars");
    expect(persistablePlanetId("earth")).toBe("jupiter");
    expect(persistablePlanetId("venus")).toBe("venus");
  });

  it("exits Earth when a normal planet snapshot is requested", () => {
    const earth = earthSnapshot(WHEN, LA, DEFAULT_LOCATION, { night: true });
    const jupiter = planetSnapshot("jupiter", WHEN, LA, { night: true });
    expect(earth.id).toBe("earth");
    expect(jupiter.id).toBe("jupiter");
    expect(jupiter.moons.length).toBeGreaterThan(0);
    expect(earth.moons).toEqual([]);
  });
});

describe("Earth–Sun geometry", () => {
  it("matches astronomy-engine heliocentric distance and stays inside 0.983–1.017 AU", () => {
    for (const when of [WHEN, PERIHELION_SEASON, APHELION_SEASON]) {
      const au = earthSunDistanceAu(when);
      expect(au).toBeCloseTo(HelioDistance(Body.Earth, when), 8);
      expect(au).toBeGreaterThan(0.982);
      expect(au).toBeLessThan(1.018);
    }
    expect(earthSunDistanceAu(PERIHELION_SEASON)).toBeLessThan(earthSunDistanceAu(APHELION_SEASON));
  });

  it("puts the December subsolar point in the southern hemisphere", () => {
    const sub = subsolarPoint(WHEN);
    expect(sub.latDeg).toBeLessThan(-20);
    expect(sub.latDeg).toBeGreaterThan(-24.5);
    expect(sub.lonDeg).toBeGreaterThan(-180);
    expect(sub.lonDeg).toBeLessThanOrEqual(180);
  });

  it("counts down to the next perihelion or aphelion", () => {
    const next = nextEarthApsis(WHEN);
    expect(next).not.toBeNull();
    expect(next!.days).toBeGreaterThan(0);
    expect(next!.days).toBeLessThan(200);
    expect(["perihelion", "aphelion"]).toContain(next!.kind);
    expect(formatApsisCountdown(next)).toMatch(/Perihelion|Aphelion/);
  });
});

describe("observer pin and globe orientation", () => {
  it("places the default Los Angeles pin at the stored latitude and longitude", () => {
    const pin = observerPinLatLon(DEFAULT_LOCATION);
    expect(pin.latDeg).toBeCloseTo(34.0522, 4);
    expect(pin.lonDeg).toBeCloseTo(-118.2437, 4);
    const dir = geographicToEqj(WHEN, pin.latDeg, pin.lonDeg);
    expect(lengthOf(dir)).toBeCloseTo(1, 6);
    const snap = earthSnapshot(WHEN, LA, DEFAULT_LOCATION);
    expect(snap.earth.observerLatDeg).toBeCloseTo(34.0522, 4);
    expect(snap.earth.observerLonDeg).toBeCloseTo(-118.2437, 4);
    expect(dot(snap.earth.observerDir, dir)).toBeCloseTo(1, 6);
  });

  it("keeps the observer on the camera-facing hemisphere and uses real axial tilt", () => {
    const snap = earthSnapshot(WHEN, LA, DEFAULT_LOCATION, { night: true });
    expect(isEarthSnapshot(snap)).toBe(true);
    expect(dot(snap.toEarth, snap.earth.observerDir)).toBeGreaterThan(0.35);
    const north = RotationAxis(Body.Earth, WHEN).north;
    expect(snap.north.x).toBeCloseTo(north.x, 6);
    expect(snap.north.y).toBeCloseTo(north.y, 6);
    expect(snap.north.z).toBeCloseTo(north.z, 6);
    expect(snap.earth.axialTiltDeg).toBeCloseTo(23.44, 2);
    const cam = earthCameraDirection(snap.earth.observerDir, snap.toSun);
    expect(lengthOf(cam)).toBeCloseTo(1, 6);
    expect(earthTextureSubLon(WHEN, snap.toEarth)).toBeGreaterThanOrEqual(0);
    expect(earthTextureSubLon(WHEN, snap.toEarth)).toBeLessThan(360);
  });

  it("puts Los Angeles west of New York on the un-mirrored front hemisphere", () => {
    const noon = new Date("2026-12-30T20:00:00Z");
    const snap = earthSnapshot(noon, LA, DEFAULT_LOCATION, { night: true });
    const losAngeles = earthFrontScreen(noon, 34.0522, -118.2437, snap.toEarth, snap.north);
    const newYork = earthFrontScreen(noon, 40.7128, -74.006, snap.toEarth, snap.north);
    expect(losAngeles.front).toBeGreaterThan(0.2);
    expect(newYork.front).toBeGreaterThan(0.2);
    expect(losAngeles.x).toBeLessThan(newYork.x);
    expect(losAngeles.y).toBeGreaterThan(0);
    const subsolar = earthFrontScreen(noon, snap.earth.subsolar.latDeg, snap.earth.subsolar.lonDeg, snap.toEarth, snap.north);
    expect(subsolar.front).toBeGreaterThan(0.5);
    expect(Math.abs(snap.earth.subsolar.lonDeg - DEFAULT_LOCATION.lon)).toBeLessThan(8);
  });

  it("fills the Earth readout stats for Los Angeles", () => {
    const snap = earthSnapshot(WHEN, LA, DEFAULT_LOCATION, { night: true });
    expect(snap.badge).toBe("Right underfoot");
    expect(snap.altitudeDeg).toBe(-90);
    expect(snap.distanceAu).toBe(0);
    expect(snap.distanceKm).toBe(0);
    expect(snap.minAu).toBe(0.983);
    expect(snap.maxAu).toBe(1.017);
    expect(snap.earth.sunDistanceAu).toBeGreaterThan(0.98);
    expect(snap.rise).toBeInstanceOf(Date);
    expect(snap.transit).toBeInstanceOf(Date);
    expect(snap.set).toBeInstanceOf(Date);
    expect(snap.earth.dayLengthHours).toBeGreaterThan(8);
    expect(snap.earth.dayLengthHours).toBeLessThan(12);
  });
});

describe("Earth orbit hit target, wiggle, and double tap", () => {
  it("hits a generous radius around the blue Earth dot", () => {
    const snap = planetSnapshot("jupiter", WHEN, LA);
    const layout = orbitDiagramLayout(snap, DEFAULT_LOCATION, 360, 228);
    expect(hitEarthDot(layout.earth, layout.earth.x, layout.earth.y)).toBe(true);
    expect(hitEarthDot(layout.earth, layout.earth.x + EARTH_HIT_RADIUS_PX - 1, layout.earth.y)).toBe(true);
    expect(hitEarthDot(layout.earth, layout.earth.x + EARTH_HIT_RADIUS_PX + 3, layout.earth.y)).toBe(false);
  });

  it("wiggles for about 320 ms and stays still when reduced motion is on", () => {
    expect(EARTH_WIGGLE_MS).toBeGreaterThanOrEqual(250);
    expect(EARTH_WIGGLE_MS).toBeLessThanOrEqual(350);
    const mid = earthWiggle(EARTH_WIGGLE_MS * 0.35, false);
    expect(Math.hypot(mid.x, mid.y)).toBeGreaterThan(0.2);
    expect(earthWiggle(EARTH_WIGGLE_MS + 10, false)).toEqual({ x: 0, y: 0, rot: 0, scale: 1 });
    expect(earthWiggle(80, true)).toEqual({ x: 0, y: 0, rot: 0, scale: 1 });
  });

  it("treats a second tap inside the double-click window as Earth, without waiting out the wiggle", () => {
    const first = { at: 1000, x: 40, y: 50 };
    expect(earthTapKind(null, 1000, 40, 50)).toBe("single");
    expect(earthTapKind(first, 1000 + EARTH_DOUBLE_MS - 20, 42, 51)).toBe("double");
    expect(earthTapKind(first, 1000 + EARTH_DOUBLE_MS + 40, 42, 51)).toBe("single");
    expect(earthTapKind(first, 1100, 40 + EARTH_HIT_RADIUS_PX + 8, 50)).toBe("single");
  });
});
