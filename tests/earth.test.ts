import { describe, expect, it } from "vitest";
import { Body, HelioDistance, RotationAxis } from "astronomy-engine";
import {
  DEFAULT_LOCATION,
  PLANETS,
  makeObserver,
  planetSnapshot,
} from "../src/ephemeris";
import {
  EARTH_CAMERA_SIDE_DEG,
  EARTH_DOUBLE_MS,
  EARTH_HIT_RADIUS_PX,
  EARTH_WIGGLE_MS,
  earthAxisLeanDeg,
  earthCameraDirection,
  earthCompassCameraDirection,
  earthCompassSnapshot,
  earthFrontScreen,
  earthMeshLocal,
  earthMeshLocalToGeo,
  earthObliquityDeg,
  earthSeasonCaption,
  earthSnapshot,
  earthTextureUv,
  earthViewUp,
  eclipticNorthEqj,
  earthSunDistanceAu,
  earthTapKind,
  earthToSun,
  earthWiggle,
  formatApsisCountdown,
  geographicToEqj,
  hitEarthDot,
  isEarthSnapshot,
  landingPlanetId,
  nextEarthApsis,
  observerPinLatLon,
  persistablePlanetId,
  showsViewPill,
  subsolarPoint,
} from "../src/earth";
import {
  earthCloudAlpha,
  earthCloudDates,
  earthCloudImageUrl,
  earthCloudMissing,
  earthCloudOpacity,
  fillCloudGaps,
  proceduralCloudAlpha,
} from "../src/earthClouds";
import { compassSubsolarDirection, compassTextureGeographic, diskOverlay, orbitDiagramLayout, projectCompassPoint, projectedPoleMarker } from "../src/diagrams";
import { dot, lengthOf, planetSubsolarSurface } from "../src/ephemeris";
import { screenPoleAngle } from "../src/orient";
import { explanation, popupCopy, EARTH_READOUT_IDS } from "../src/explain";

const WHEN = new Date("2026-12-30T20:00:00Z");
const LA = makeObserver(DEFAULT_LOCATION);
const PERIHELION_SEASON = new Date("2026-01-04T12:00:00Z");
const APHELION_SEASON = new Date("2026-07-05T12:00:00Z");
const DECEMBER_SOLSTICE = new Date("2026-12-21T20:00:00Z");
const JUNE_SOLSTICE = new Date("2026-06-21T12:00:00Z");
const MARCH_EQUINOX = new Date("2026-03-20T12:00:00Z");
const SEPTEMBER_EQUINOX = new Date("2026-09-23T12:00:00Z");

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

  it("gives the subsolar latitude and axis lean the right sign at solstices and equinoxes", () => {
    const december = subsolarPoint(DECEMBER_SOLSTICE);
    const june = subsolarPoint(JUNE_SOLSTICE);
    const march = subsolarPoint(MARCH_EQUINOX);
    const september = subsolarPoint(SEPTEMBER_EQUINOX);
    expect(december.latDeg).toBeLessThan(-23);
    expect(june.latDeg).toBeGreaterThan(23);
    expect(Math.abs(march.latDeg)).toBeLessThan(1.2);
    expect(Math.abs(september.latDeg)).toBeLessThan(1.2);
    expect(earthAxisLeanDeg(DECEMBER_SOLSTICE)).toBeLessThan(-22);
    expect(earthAxisLeanDeg(JUNE_SOLSTICE)).toBeGreaterThan(22);
    expect(Math.abs(earthAxisLeanDeg(MARCH_EQUINOX))).toBeLessThan(1.5);
    expect(Math.abs(earthAxisLeanDeg(SEPTEMBER_EQUINOX))).toBeLessThan(1.5);
    expect(earthSeasonCaption(DECEMBER_SOLSTICE, DEFAULT_LOCATION.lat)).toMatch(/Northern winter/);
    expect(earthSeasonCaption(DECEMBER_SOLSTICE, DEFAULT_LOCATION.lat)).toMatch(/away from the Sun/);
    expect(earthSeasonCaption(JUNE_SOLSTICE, DEFAULT_LOCATION.lat)).toMatch(/Northern summer/);
    expect(earthSeasonCaption(JUNE_SOLSTICE, DEFAULT_LOCATION.lat)).toMatch(/toward the Sun/);
    expect(earthSeasonCaption(JUNE_SOLSTICE, -34)).toMatch(/Southern winter/);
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

  it("centers the main globe on the observer with Earth north up", () => {
    const snap = earthSnapshot(WHEN, LA, DEFAULT_LOCATION, { night: true });
    expect(isEarthSnapshot(snap)).toBe(true);
    const north = RotationAxis(Body.Earth, WHEN).north;
    expect(snap.north.x).toBeCloseTo(north.x, 6);
    expect(snap.north.y).toBeCloseTo(north.y, 6);
    expect(snap.north.z).toBeCloseTo(north.z, 6);
    expect(snap.earth.axialTiltDeg).toBeCloseTo(earthObliquityDeg(WHEN), 5);
    expect(dot(snap.toEarth, snap.earth.observerDir)).toBeGreaterThan(0.999);
    const cam = earthCameraDirection(WHEN, DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon);
    expect(dot(cam, snap.toEarth)).toBeCloseTo(1, 6);
    const up = earthViewUp(snap.toEarth, snap.north, 40);
    expect(screenPoleAngle(snap.north, snap.toEarth, up)).toBeCloseTo(0, 5);
    expect(showsViewPill("earth")).toBe(false);
    expect(showsViewPill("jupiter")).toBe(true);
    const compassCam = earthCompassCameraDirection(WHEN, snap.toSun);
    expect(Math.abs(dot(compassCam, eclipticNorthEqj(WHEN)))).toBeLessThan(0.02);
    const side = (Math.acos(Math.max(-1, Math.min(1, dot(compassCam, earthToSun(WHEN))))) * 180) / Math.PI;
    expect(side).toBeGreaterThan(EARTH_CAMERA_SIDE_DEG - 8);
    expect(side).toBeLessThan(EARTH_CAMERA_SIDE_DEG + 8);
    expect(dot(geographicToEqj(WHEN, snap.earth.subsolar.latDeg, snap.earth.subsolar.lonDeg), snap.toSun)).toBeGreaterThan(0.999);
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

  it("keeps the observer pin centered while the terminator moves", () => {
    const t0 = new Date("2026-12-30T02:15:00Z");
    const samples = [0, 6, 12].map((hours) => {
      const date = new Date(t0.getTime() + hours * 3_600_000);
      const snap = earthSnapshot(date, LA, DEFAULT_LOCATION, { night: true });
      const pin = earthFrontScreen(date, DEFAULT_LOCATION.lat, DEFAULT_LOCATION.lon, snap.toEarth, snap.north);
      const sun = earthFrontScreen(date, snap.earth.subsolar.latDeg, snap.earth.subsolar.lonDeg, snap.toEarth, snap.north);
      const up = earthViewUp(snap.toEarth, snap.north);
      return { snap, pin, sun, poleAngle: screenPoleAngle(snap.north, snap.toEarth, up) };
    });
    for (const sample of samples) {
      expect(sample.pin.x).toBeCloseTo(0, 5);
      expect(sample.pin.y).toBeCloseTo(0, 5);
      expect(sample.pin.front).toBeGreaterThan(0.999);
      expect(sample.poleAngle).toBeCloseTo(0, 5);
    }
    expect(Math.abs(samples[1]!.sun.x - samples[0]!.sun.x)).toBeGreaterThan(0.4);
    expect(samples[0]!.snap.subLonDeg).toBeCloseTo(samples[1]!.snap.subLonDeg, 4);
    expect(dot(samples[0]!.snap.toEarth, samples[1]!.snap.toEarth)).toBeLessThan(0.98);
  });

  it("centers the pin for Los Angeles, Tromsø, and Ushuaia and keeps the compass edge-on", () => {
    const cases = [
      { name: "Los Angeles", lat: 34.0522, lon: -118.2437, day: new Date("2026-12-30T20:00:00Z") },
      { name: "Tromsø", lat: 69.6492, lon: 18.9553, day: new Date("2026-12-30T11:00:00Z") },
      { name: "Ushuaia", lat: -54.8019, lon: -68.303, day: new Date("2026-06-21T16:30:00Z") },
    ] as const;
    for (const place of cases) {
      const location = { name: place.name, lat: place.lat, lon: place.lon, elevation: 0 };
      const snap = earthSnapshot(place.day, makeObserver(location), location, { night: true });
      const pin = earthFrontScreen(place.day, place.lat, place.lon, snap.toEarth, snap.north);
      const compass = earthCompassSnapshot(snap);
      expect(pin.front, place.name).toBeGreaterThan(0.999);
      expect(Math.abs(pin.x), place.name).toBeLessThan(0.02);
      expect(Math.abs(pin.y), place.name).toBeLessThan(0.02);
      expect(Math.abs(dot(compass.toEarth, compass.earth.eclipticNorth)), place.name).toBeLessThan(0.02);
      const compassUp = earthViewUp(compass.toEarth, compass.earth.eclipticNorth);
      expect(screenPoleAngle(compass.earth.eclipticNorth, compass.toEarth, compassUp), place.name).toBeCloseTo(0, 5);
    }
  });

  it("places the Earth compass marker on the projected north end of the spin axis", () => {
    const date = new Date("2026-12-30T20:00:00Z");
    const snap = earthCompassSnapshot(earthSnapshot(date, LA, DEFAULT_LOCATION, { night: true }));
    const up = snap.earth.eclipticNorth;
    const overlay = diskOverlay(snap.north, snap.toEarth, snap.toSun, up, false);
    const marker = projectedPoleMarker(snap.north, snap.toEarth, up, false);
    const northEnd = overlay.meridian[overlay.meridian.length - 1]!;
    const axisLen = Math.hypot(northEnd.x, northEnd.y) || 1;
    expect(marker.x).toBeCloseTo(overlay.pole.x, 6);
    expect(marker.y).toBeCloseTo(overlay.pole.y, 6);
    expect(marker.x).toBeCloseTo(northEnd.x / axisLen, 5);
    expect(marker.y).toBeCloseTo(northEnd.y / axisLen, 5);
    const mirrored = projectedPoleMarker(snap.north, snap.toEarth, up, true);
    expect(Math.abs(marker.x)).toBeGreaterThan(0.15);
    expect(Math.sign(marker.x)).toBe(-Math.sign(mirrored.x));
  });

  it("places the compass subsolar dot on the true subsolar point", () => {
    const cases = [
      { date: new Date("2026-03-20T14:46:00Z"), lat: 0 },
      { date: new Date("2026-09-23T00:05:00Z"), lat: 0 },
      { date: new Date("2026-06-21T12:00:00Z"), lat: 23.4 },
      { date: new Date("2026-12-21T20:00:00Z"), lat: -23.4 },
    ];
    for (const row of cases) {
      const live = earthSnapshot(row.date, LA, DEFAULT_LOCATION, { night: true });
      const snap = earthCompassSnapshot(live);
      const sub = subsolarPoint(row.date);
      const surface = compassSubsolarDirection(snap);
      const overlay = diskOverlay(snap.north, snap.toEarth, surface, snap.earth.eclipticNorth, false);
      const screen = projectCompassPoint(
        geographicToEqj(row.date, sub.latDeg, sub.lonDeg),
        snap.toEarth,
        snap.earth.eclipticNorth,
        false,
      );
      expect(sub.latDeg, row.date.toISOString()).toBeGreaterThan(row.lat - 0.6);
      expect(sub.latDeg, row.date.toISOString()).toBeLessThan(row.lat + 0.6);
      expect(dot(surface, snap.toSun), row.date.toISOString()).toBeGreaterThan(0.999);
      expect(dot(surface, snap.north), row.date.toISOString()).toBeCloseTo(Math.sin((sub.latDeg * Math.PI) / 180), 5);
      expect(overlay.subSolar.x, row.date.toISOString()).toBeCloseTo(screen.x, 5);
      expect(overlay.subSolar.y, row.date.toISOString()).toBeCloseTo(screen.y, 5);
      expect(overlay.subSolar.front, row.date.toISOString()).toBeCloseTo(screen.front, 5);
      expect(dot(surface, snap.toSun), row.date.toISOString()).toBeGreaterThan(dot(snap.north, snap.toSun));
      expect(dot(surface, snap.toSun), row.date.toISOString()).toBeGreaterThan(
        dot(geographicToEqj(row.date, sub.latDeg + 8, sub.lonDeg), snap.toSun),
      );
      expect(dot(live.toSun, geographicToEqj(row.date, sub.latDeg, sub.lonDeg))).toBeGreaterThan(0.999);
      if (overlay.subSolar.front > 0) {
        const pa = screenPoleAngle(snap.north, snap.toEarth, snap.earth.eclipticNorth);
        const painted = compassTextureGeographic(snap, pa, true, overlay.subSolar.x, overlay.subSolar.y);
        expect(painted, row.date.toISOString()).not.toBeNull();
        expect(painted!.latDeg, row.date.toISOString()).toBeGreaterThan(sub.latDeg - 1);
        expect(painted!.latDeg, row.date.toISOString()).toBeLessThan(sub.latDeg + 1);
        const dlon = ((painted!.lonDeg - sub.lonDeg + 540) % 360) - 180;
        expect(Math.abs(dlon), row.date.toISOString()).toBeLessThan(1);
      }
    }
    const later = new Date("2026-06-21T18:00:00Z");
    const noon = subsolarPoint(JUNE_SOLSTICE);
    const spun = subsolarPoint(later);
    expect(Math.abs(spun.lonDeg - noon.lonDeg)).toBeGreaterThan(40);
    expect(spun.latDeg).toBeCloseTo(noon.latDeg, 1);

    const equinox = earthCompassSnapshot(earthSnapshot(MARCH_EQUINOX, LA, DEFAULT_LOCATION, { night: true }));
    const farSide = diskOverlay(
      equinox.north,
      { x: -equinox.toEarth.x, y: -equinox.toEarth.y, z: -equinox.toEarth.z },
      compassSubsolarDirection(equinox),
      equinox.earth.eclipticNorth,
      false,
    ).subSolar;
    expect(farSide.front).toBeLessThan(0);
  });

  it("runs the Earth compass terminator through both poles at the equinoxes", () => {
    for (const date of [MARCH_EQUINOX, SEPTEMBER_EQUINOX]) {
      const snap = earthCompassSnapshot(earthSnapshot(date, LA, DEFAULT_LOCATION, { night: true }));
      expect(Math.abs(dot(snap.north, snap.toSun)), date.toISOString()).toBeLessThan(0.03);
      const overlay = diskOverlay(snap.north, snap.toEarth, compassSubsolarDirection(snap), snap.earth.eclipticNorth, false);
      const northPole = overlay.meridian[overlay.meridian.length - 1]!;
      const southPole = overlay.meridian[0]!;
      expect(Math.hypot(northPole.x, northPole.y), date.toISOString()).toBeGreaterThan(0.2);
      expect(Math.hypot(southPole.x, southPole.y), date.toISOString()).toBeGreaterThan(0.2);
    }
  });

  it("places each planet compass dot on that planet's subsolar point", () => {
    const date = new Date("2026-06-21T12:00:00Z");
    for (const id of ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"] as const) {
      const snap = planetSnapshot(id, date, LA);
      const sub = planetSubsolarSurface(id, date, snap.toSun);
      const overlay = diskOverlay(snap.north, snap.toEarth, compassSubsolarDirection(snap));
      const fromSun = diskOverlay(snap.north, snap.toEarth, snap.toSun);
      const poleLat = (Math.asin(Math.max(-1, Math.min(1, dot(snap.north, snap.toSun) / (Math.hypot(snap.north.x, snap.north.y, snap.north.z) * Math.hypot(snap.toSun.x, snap.toSun.y, snap.toSun.z))))) * 180) / Math.PI;
      expect(sub.latDeg, id).toBeCloseTo(poleLat, 5);
      const sun = {
        x: snap.toSun.x / Math.hypot(snap.toSun.x, snap.toSun.y, snap.toSun.z),
        y: snap.toSun.y / Math.hypot(snap.toSun.x, snap.toSun.y, snap.toSun.z),
        z: snap.toSun.z / Math.hypot(snap.toSun.x, snap.toSun.y, snap.toSun.z),
      };
      const north = {
        x: snap.north.x / Math.hypot(snap.north.x, snap.north.y, snap.north.z),
        y: snap.north.y / Math.hypot(snap.north.x, snap.north.y, snap.north.z),
        z: snap.north.z / Math.hypot(snap.north.x, snap.north.y, snap.north.z),
      };
      expect(dot(sub.direction, sun), id).toBeGreaterThan(0.999);
      expect(dot(compassSubsolarDirection(snap), sun), id).toBeGreaterThan(0.999);
      expect(overlay.subSolar.x, id).toBeCloseTo(fromSun.subSolar.x, 5);
      expect(overlay.subSolar.y, id).toBeCloseTo(fromSun.subSolar.y, 5);
      expect(dot(sub.direction, sun), id).toBeGreaterThan(dot(north, sun));
    }
  });

  it("draws the Earth compass with east to the right", () => {
    const date = new Date("2026-12-30T14:08:00Z");
    const snap = earthCompassSnapshot(earthSnapshot(date, LA, DEFAULT_LOCATION, { night: true }));
    const chile = projectCompassPoint(geographicToEqj(date, -33.45, -70.67), snap.toEarth, snap.earth.eclipticNorth, false);
    const brazil = projectCompassPoint(geographicToEqj(date, -15.78, -47.93), snap.toEarth, snap.earth.eclipticNorth, false);
    const africa = projectCompassPoint(geographicToEqj(date, 5, 20), snap.toEarth, snap.earth.eclipticNorth, false);
    const sub = projectCompassPoint(compassSubsolarDirection(snap), snap.toEarth, snap.earth.eclipticNorth, false);
    expect(brazil.front).toBeGreaterThan(0.2);
    expect(africa.front).toBeGreaterThan(0.2);
    expect(brazil.x).toBeGreaterThan(chile.x);
    expect(africa.x).toBeGreaterThan(brazil.x);
    expect(sub.x).toBeGreaterThan(brazil.x);
    expect(sub.x).toBeLessThan(africa.x);
    expect(sub.front).toBeGreaterThan(0.2);
    const pa = screenPoleAngle(snap.north, snap.toEarth, snap.earth.eclipticNorth);
    const painted = compassTextureGeographic(snap, pa, true, brazil.x, brazil.y);
    expect(painted).not.toBeNull();
    expect(painted!.latDeg).toBeGreaterThan(-16.8);
    expect(painted!.latDeg).toBeLessThan(-14.8);
    expect(painted!.lonDeg).toBeGreaterThan(-48.9);
    expect(painted!.lonDeg).toBeLessThan(-46.9);
  });

  it("fills the Earth readout stats for Los Angeles", () => {
    const snap = earthSnapshot(WHEN, LA, DEFAULT_LOCATION, { night: true });
    expect(snap.badge).toBe("Standing on Earth");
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
    expect(earthCloudMissing(0, 0, 0, 255)).toBe(true);
    expect(earthCloudMissing(18, 42, 78, 255)).toBe(false);
  });

  it("fills north and south polar no-data caps with matching procedural clouds", () => {
    const width = 64;
    const height = 32;
    const source = winterCaps(width, height, { north: true, south: true });
    const filled = fillCloudGaps(source, width, height);
    const alphaAt = (x: number, y: number) => filled[(y * width + x) * 4 + 3] ?? 0;
    const rowMean = (y: number) => {
      let sum = 0;
      for (let x = 0; x < width; x++) sum += alphaAt(x, y);
      return sum / width;
    };

    expect(rowMean(0)).toBeGreaterThan(12);
    expect(rowMean(height - 1)).toBeGreaterThan(12);
    expect(rowMean(0)).toBeLessThan(230);
    expect(rowMean(height - 1)).toBeLessThan(230);
    expect(Math.abs(rowMean(0) - rowMean(height - 1))).toBeLessThan(40);

    let northJump = 0;
    let southJump = 0;
    for (let x = 0; x < width; x++) {
      northJump = Math.max(northJump, Math.abs(alphaAt(x, 4) - alphaAt(x, 5)));
      southJump = Math.max(southJump, Math.abs(alphaAt(x, height - 6) - alphaAt(x, height - 5)));
    }
    expect(northJump).toBeLessThan(90);
    expect(southJump).toBeLessThan(90);
    expect(proceduralCloudAlpha(90, 0)).toBeCloseTo(proceduralCloudAlpha(90, 180), 5);
    expect(proceduralCloudAlpha(-90, 40)).toBeCloseTo(proceduralCloudAlpha(-90, -120), 5);
    expect(proceduralCloudAlpha(12, -180)).toBeCloseTo(proceduralCloudAlpha(12, 180), 5);
  });

  it("fills a southern winter cap the same way as a northern winter cap", () => {
    const width = 64;
    const height = 32;
    const north = fillCloudGaps(winterCaps(width, height, { north: true, south: false }), width, height);
    const south = fillCloudGaps(winterCaps(width, height, { north: false, south: true }), width, height);
    const rowMean = (filled: Uint8ClampedArray, y: number) => {
      let sum = 0;
      for (let x = 0; x < width; x++) sum += filled[(y * width + x) * 4 + 3] ?? 0;
      return sum / width;
    };
    expect(rowMean(north, 0)).toBeGreaterThan(18);
    expect(rowMean(south, height - 1)).toBeGreaterThan(18);
    expect(Math.abs(rowMean(north, 0) - rowMean(south, height - 1))).toBeLessThan(36);
    expect(Math.abs(rowMean(north, 4) - rowMean(south, height - 5))).toBeLessThan(36);

    const flippedSouth = flipVertical(winterCaps(width, height, { north: false, south: true }), width, height);
    const filledFlipped = fillCloudGaps(flippedSouth, width, height);
    expect(Math.abs(rowMean(north, 0) - rowMean(filledFlipped, 0))).toBeLessThan(28);
  });

  it("fills dark swath gaps instead of leaving empty holes", () => {
    const width = 64;
    const height = 32;
    const source = winterCaps(width, height, { north: false, south: false });
    for (let y = 12; y < 20; y++) {
      for (let x = 20; x < 36; x++) {
        const i = (y * width + x) * 4;
        source[i] = 0;
        source[i + 1] = 0;
        source[i + 2] = 0;
      }
    }
    const filled = fillCloudGaps(source, width, height);
    let minGap = 255;
    for (let y = 12; y < 20; y++) {
      for (let x = 20; x < 36; x++) {
        minGap = Math.min(minGap, filled[(y * width + x) * 4 + 3] ?? 0);
      }
    }
    expect(minGap).toBeGreaterThan(18);
  });
});

function winterCaps(
  width: number,
  height: number,
  caps: { north: boolean; south: boolean },
): Uint8ClampedArray {
  const source = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const polarCap = (caps.north && y < 5) || (caps.south && y >= height - 5);
      const cloudBand = y === 8 || y === height - 9;
      if (polarCap) {
        source[i] = 0;
        source[i + 1] = 0;
        source[i + 2] = 0;
      } else if (cloudBand) {
        source[i] = 230;
        source[i + 1] = 232;
        source[i + 2] = 236;
      } else {
        source[i] = 24;
        source[i + 1] = 48;
        source[i + 2] = 86;
      }
      source[i + 3] = 255;
    }
  }
  return source;
}

function flipVertical(source: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(source.length);
  for (let y = 0; y < height; y++) {
    const src = y * width * 4;
    const dst = (height - 1 - y) * width * 4;
    out.set(source.subarray(src, src + width * 4), dst);
  }
  return out;
}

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

describe("Earth readout copy", () => {
  const genericPlanetBits = [
    /climbs above the horizon/,
    /The next time Earth/,
    /crosses the north–south line overhead/,
    /drops below the horizon/,
    /How high Earth is above the horizon/,
    /distance from the center of the Earth to the center of Earth/,
    /0 km from you/,
  ];

  it("gives every Earth row its own title and explanation", () => {
    const titles: Record<string, string> = {
      visibility: "Visibility",
      sundistance: "Sun distance",
      rise: "Sunrise",
      transit: "Solar noon",
      set: "Sunset",
      daylength: "Day length",
      solaralt: "Solar altitude",
      axial: "Axial tilt",
    };
    for (const id of EARTH_READOUT_IDS) {
      const text = explanation(id, "Los Angeles", "Earth", "earth");
      expect(text.title, id).toBe(titles[id]);
      expect(text.body.length, id).toBeGreaterThan(80);
      for (const bit of genericPlanetBits) {
        expect(text.body, id).not.toMatch(bit);
      }
      const planet = explanation(id === "rise" ? "rise" : "altitude", "Los Angeles", "Jupiter");
      if (id === "rise") expect(text.body).not.toBe(planet.body);
    }
    const sunrise = explanation("rise", "Los Angeles", "Earth", "earth");
    expect(sunrise.body).toMatch(/Sun rises/);
    expect(sunrise.body).toMatch(/refraction/);
    expect(sunrise.body).toMatch(/upper limb/);
    const popup = popupCopy("rise", "7:12 AM", "Los Angeles", "Earth", "earth");
    expect(popup.subtitle).toBe("Sunrise");
    expect(popup.subtitle).not.toBe("Rise");
  });

  it("does not reuse the generic planet Rise popup on Earth", () => {
    const earth = popupCopy("rise", "7:12 AM", "Los Angeles", "Earth", "earth");
    const jupiter = popupCopy("rise", "7:12 AM", "Los Angeles", "Jupiter", "jupiter");
    expect(jupiter.subtitle).toBe("Rise");
    expect(jupiter.body).toMatch(/climbs above the horizon/);
    expect(earth.subtitle).toBe("Sunrise");
    expect(earth.body).not.toMatch(/climbs above the horizon/);
    expect(earth.body).not.toMatch(/Rise already includes/);
  });
});
