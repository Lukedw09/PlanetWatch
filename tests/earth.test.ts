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
  earthMeshLocal,
  earthMeshLocalToGeo,
  earthSnapshot,
  earthTextureUv,
  earthViewUp,
  eqjToGeographic,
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
import {
  earthCloudAlpha,
  earthCloudDates,
  earthCloudImageUrl,
  earthCloudOpacity,
} from "../src/earthClouds";
import { orbitDiagramLayout } from "../src/diagrams";
import { dot, lengthOf } from "../src/ephemeris";
import { screenPoleAngle } from "../src/orient";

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

  it("maps city pins onto the Earth texture UV convention", () => {
    const cities = [
      ["Los Angeles", 34.0522, -118.2437],
      ["Miami", 25.7617, -80.1918],
      ["London", 51.5072, -0.1276],
      ["Tokyo", 35.6762, 139.6503],
    ] as const;
    for (const [name, lat, lon] of cities) {
      const local = earthMeshLocal(lat, lon);
      const geo = earthMeshLocalToGeo(local);
      const uv = earthTextureUv(lat, lon);
      expect(geo.latDeg, name).toBeCloseTo(lat, 5);
      expect(geo.lonDeg, name).toBeCloseTo(lon, 5);
      expect(uv.u, name).toBeCloseTo((lon + 180) / 360, 6);
      expect(uv.v, name).toBeCloseTo((90 - lat) / 180, 6);
      expect(Math.hypot(local.x, local.y, local.z), name).toBeCloseTo(1, 6);
    }
    const losAngeles = earthMeshLocal(34.0522, -118.2437);
    const miami = earthMeshLocal(25.7617, -80.1918);
    expect(losAngeles.x).toBeLessThan(miami.x);
  });

  it("faces the observer with geographic north up", () => {
    const night = new Date("2026-12-30T02:15:00Z");
    const florida = { name: "Florida", lat: 30.44, lon: -84.28, elevation: 0 };
    const snap = earthSnapshot(night, makeObserver(florida), florida, { night: true });
    const camera = eqjToGeographic(night, snap.toEarth);
    expect(camera.latDeg).toBeCloseTo(florida.lat, 4);
    expect(camera.lonDeg).toBeCloseTo(florida.lon, 4);
    expect(dot(snap.toEarth, snap.earth.observerDir)).toBeGreaterThan(0.999);
    expect(snap.earth.solarAltitudeDeg).toBeLessThan(-6);
    const up = earthViewUp(snap.toEarth, snap.north, 0);
    expect(screenPoleAngle(snap.north, snap.toEarth, up)).toBeCloseTo(0, 5);
  });

  it("keeps the pin and continents upright while the terminator sweeps", () => {
    const florida = { name: "Florida", lat: 30.44, lon: -84.28, elevation: 0 };
    const observer = makeObserver(florida);
    const t0 = new Date("2026-12-30T02:15:00Z");
    const samples = [0, 6, 12].map((hours) => {
      const date = new Date(t0.getTime() + hours * 3_600_000);
      const snap = earthSnapshot(date, observer, florida, { night: true });
      const pin = earthFrontScreen(date, florida.lat, florida.lon, snap.toEarth, snap.north);
      const pole = earthFrontScreen(date, 90, 0, snap.toEarth, snap.north);
      const sun = earthFrontScreen(date, snap.earth.subsolar.latDeg, snap.earth.subsolar.lonDeg, snap.toEarth, snap.north);
      const up = earthViewUp(snap.toEarth, snap.north, 0);
      return { date, snap, pin, pole, sun, poleAngle: screenPoleAngle(snap.north, snap.toEarth, up) };
    });
    for (const sample of samples) {
      expect(sample.pin.x).toBeCloseTo(0, 5);
      expect(sample.pin.y).toBeCloseTo(0, 5);
      expect(sample.pin.front).toBeGreaterThan(0.999);
      expect(sample.pole.x).toBeCloseTo(0, 5);
      expect(sample.pole.y).toBeGreaterThan(0.7);
      expect(sample.poleAngle).toBeCloseTo(0, 5);
      const camera = eqjToGeographic(sample.date, sample.snap.toEarth);
      expect(camera.latDeg).toBeCloseTo(florida.lat, 4);
      expect(camera.lonDeg).toBeCloseTo(florida.lon, 4);
    }
    expect(Math.abs(samples[1]!.sun.x - samples[0]!.sun.x)).toBeGreaterThan(0.4);
    expect(Math.abs(samples[2]!.sun.x - samples[0]!.sun.x)).toBeGreaterThan(0.4);
    expect(samples[0]!.snap.subLonDeg).toBeCloseTo(samples[1]!.snap.subLonDeg, 4);
    expect(samples[0]!.snap.subLonDeg).toBeCloseTo(samples[2]!.snap.subLonDeg, 4);
  });

  it("maps Los Angeles, Florida, and London pins onto the city longitudes", () => {
    const cities = [
      { name: "Los Angeles", lat: 34.0522, lon: -118.2437 },
      { name: "Tallahassee", lat: 30.44, lon: -84.28 },
      { name: "London", lat: 51.5072, lon: -0.1276 },
    ];
    const when = new Date("2026-12-30T02:15:00Z");
    for (const city of cities) {
      const location = { name: city.name, lat: city.lat, lon: city.lon, elevation: 0 };
      const snap = earthSnapshot(when, makeObserver(location), location, { night: true });
      const pin = earthFrontScreen(when, city.lat, city.lon, snap.toEarth, snap.north);
      expect(pin.x, city.name).toBeCloseTo(0, 5);
      expect(pin.y, city.name).toBeCloseTo(0, 5);
      expect(earthMeshLocalToGeo(earthMeshLocal(city.lat, city.lon)).lonDeg, city.name).toBeCloseTo(city.lon, 5);
    }
  });

  it("puts Los Angeles west of New York on the un-mirrored front hemisphere", () => {
    const noon = new Date("2026-12-30T20:00:00Z");
    const snap = earthSnapshot(noon, LA, DEFAULT_LOCATION, { night: true });
    const losAngeles = earthFrontScreen(noon, 34.0522, -118.2437, snap.toEarth, snap.north);
    const newYork = earthFrontScreen(noon, 40.7128, -74.006, snap.toEarth, snap.north);
    expect(losAngeles.front).toBeGreaterThan(0.2);
    expect(newYork.front).toBeGreaterThan(0.2);
    expect(losAngeles.x).toBeLessThan(newYork.x);
    expect(Math.abs(losAngeles.x)).toBeLessThan(0.02);
    expect(Math.abs(losAngeles.y)).toBeLessThan(0.02);
    expect(newYork.x).toBeGreaterThan(0.3);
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

describe("live Earth clouds", () => {
  it("shows clouds near live time and fades them out by six hours", () => {
    const now = Date.parse("2026-12-30T02:15:00Z");
    expect(earthCloudOpacity(now, now)).toBe(1);
    expect(earthCloudOpacity(now + 30 * 60_000, now)).toBe(1);
    expect(earthCloudOpacity(now + 3.5 * 3_600_000, now)).toBeGreaterThan(0.2);
    expect(earthCloudOpacity(now + 3.5 * 3_600_000, now)).toBeLessThan(0.8);
    expect(earthCloudOpacity(now + 6 * 3_600_000, now)).toBe(0);
    expect(earthCloudOpacity(now - 7 * 3_600_000, now)).toBe(0);
  });

  it("builds a CORS-friendly GIBS equirectangular cloud URL and walks recent dates", () => {
    const url = earthCloudImageUrl("2026-12-28");
    expect(url.startsWith("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?")).toBe(true);
    expect(url).toContain("VIIRS_NOAA20_CorrectedReflectance_TrueColor");
    expect(url).toContain("BBOX=-180%2C-90%2C180%2C90");
    expect(url).toContain("TIME=2026-12-28");
    expect(earthCloudDates(new Date("2026-12-30T02:15:00Z"), 3)).toEqual([
      "2026-12-30",
      "2026-12-29",
      "2026-12-28",
    ]);
  });

  it("treats bright gray pixels as cloud and dark ocean as clear", () => {
    expect(earthCloudAlpha(230, 232, 235, 255, 20)).toBeGreaterThan(0.6);
    expect(earthCloudAlpha(20, 40, 70, 255, 10)).toBe(0);
    expect(earthCloudAlpha(0, 0, 0, 255, 0)).toBe(0);
    expect(earthCloudAlpha(240, 240, 240, 255, 80)).toBeLessThan(earthCloudAlpha(240, 240, 240, 255, 20));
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
