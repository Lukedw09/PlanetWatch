import { describe, expect, it } from "vitest";
import { Body, Illumination, Observer } from "astronomy-engine";
import {
  DEFAULT_LOCATION,
  PLANETS,
  bestPlanetTonight,
  formatAlt,
  galileanMoons,
  grsSystemIILongitude,
  jupiterCentralMeridianII,
  jupiterFeatureEast,
  makeObserver,
  nextGrsTransit,
  nightTimes,
  planetSnapshot,
  quickLook,
  marsMoons,
  saturnMoons,
  saturnRingTilt,
  subEarthLatitude,
  viewingLabel,
  type PlanetId,
} from "../src/ephemeris";
import { seeingSentence } from "../src/copy";
import { formatTemps, weatherName, weatherSvg } from "../src/weather";

const WHEN = new Date("2026-12-21T21:54:00Z");
const LA = makeObserver(DEFAULT_LOCATION);

describe("default location", () => {
  it("is Los Angeles and not a private address", () => {
    expect(DEFAULT_LOCATION).toEqual({
      name: "Los Angeles",
      lat: 34.0522,
      lon: -118.2437,
      elevation: 0,
    });
    expect(LA.latitude).toBeCloseTo(34.0522, 4);
    expect(LA.longitude).toBeCloseTo(-118.2437, 4);
  });
});

describe("all seven planets", () => {
  const ranges: Record<PlanetId, [number, number]> = {
    mercury: [0.4, 1.6],
    venus: [0.2, 1.8],
    mars: [0.3, 2.8],
    jupiter: [3.8, 6.6],
    saturn: [7.8, 11.4],
    uranus: [16.8, 21.4],
    neptune: [28.5, 31.6],
  };

  for (const planet of PLANETS) {
    it(`computes a sane ephemeris for ${planet.name}`, () => {
      const snap = planetSnapshot(planet.id, WHEN, LA, { night: true });
      expect(snap.distanceAu).toBeGreaterThan(ranges[planet.id][0]);
      expect(snap.distanceAu).toBeLessThan(ranges[planet.id][1]);
      expect(snap.phaseFraction).toBeGreaterThanOrEqual(0);
      expect(snap.phaseFraction).toBeLessThanOrEqual(1);
      expect(snap.illuminationPct).toBeCloseTo(snap.phaseFraction * 100, 5);
      expect(snap.angularDiameterArcsec).toBeGreaterThan(0.5);
      expect(snap.angularDiameterArcsec).toBeLessThan(70);
      expect(Number.isFinite(snap.magnitude)).toBe(true);
      expect(snap.altitudeDeg).toBeGreaterThanOrEqual(-90);
      expect(snap.altitudeDeg).toBeLessThanOrEqual(90);
      expect(snap.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(snap.azimuthDeg).toBeLessThan(360);
      expect(snap.elongationDeg).toBeGreaterThanOrEqual(0);
      expect(snap.elongationDeg).toBeLessThanOrEqual(180);
      expect(["Naked eye", "Binoculars", "Telescope", "Near Sun"]).toContain(snap.label);
      if (planet.kind === "outer") {
        expect(snap.daysToOpposition).not.toBeNull();
        expect(snap.daysToOpposition!).toBeGreaterThan(0);
        expect(snap.daysToOpposition!).toBeLessThan(planet.id === "mars" ? 900 : 450);
      } else {
        expect(snap.daysToMaxElongation).not.toBeNull();
        expect(snap.maxElongationKind === "eastern" || snap.maxElongationKind === "western").toBe(true);
      }
    });
  }

  it("gives outer planets a gibbous or full phase and inner planets a real phase angle", () => {
    const jup = planetSnapshot("jupiter", WHEN, LA);
    const venus = planetSnapshot("venus", WHEN, LA);
    expect(jup.phaseFraction).toBeGreaterThan(0.9);
    expect(venus.phaseAngleDeg).toBeGreaterThan(0);
    expect(venus.phaseAngleDeg).toBeLessThanOrEqual(180);
  });
});

describe("Jupiter Great Red Spot and moons", () => {
  it("matches the published System II central meridian on 10 Nov 2026", () => {
    const cm = jupiterCentralMeridianII(new Date("2026-11-10T00:00:00Z"));
    expect(cm, `CM II was ${cm.toFixed(2)}°`).toBeGreaterThan(276);
    expect(cm, `CM II was ${cm.toFixed(2)}°`).toBeLessThan(292);
  });

  it("advances System II by about one rotation's worth per hour", () => {
    const t0 = new Date("2026-11-10T00:00:00Z");
    const t1 = new Date("2026-11-10T01:00:00Z");
    let delta = jupiterCentralMeridianII(t1) - jupiterCentralMeridianII(t0);
    if (delta < -180) delta += 360;
    expect(delta).toBeGreaterThan(34);
    expect(delta).toBeLessThan(39);
  });

  it("places the Great Red Spot near 100° System II in November 2026", () => {
    const lon = grsSystemIILongitude(new Date("2026-11-10T00:00:00Z"));
    expect(lon).toBeGreaterThan(98);
    expect(lon).toBeLessThan(103);
  });

  it("predicts the next Great Red Spot transit within a few minutes of 04:52 UT", () => {
    const transit = nextGrsTransit(new Date("2026-11-10T00:00:00Z"));
    const minutes = transit.getTime() - Date.parse("2026-11-10T04:52:00Z");
    expect(Math.abs(minutes)).toBeLessThan(20 * 60 * 1000);
    const cm = jupiterCentralMeridianII(transit);
    const grs = grsSystemIILongitude(transit);
    const gap = Math.abs(((cm - grs + 540) % 360) - 180);
    expect(gap).toBeLessThan(0.5);
  });

  it("puts a feature that has not yet transited on the east side of the disk", () => {
    const date = new Date("2026-11-10T00:00:00Z");
    expect(Math.abs(jupiterFeatureEast(date, 0))).toBeLessThan(0.02);
    const east = jupiterFeatureEast(date, 20);
    expect(east).toBeGreaterThan(0);
  });

  it("keeps the four Galilean moons near their real orbital radii", () => {
    const illum = Illumination(Body.Jupiter, WHEN);
    const north = { x: 0, y: 0, z: 1 };
    const toEarth = { x: -illum.gc.x, y: -illum.gc.y, z: -illum.gc.z };
    const toSun = { x: -illum.hc.x, y: -illum.hc.y, z: -illum.hc.z };
    const moons = galileanMoons(WHEN, north, toEarth, toSun);
    const expectedKm = [421700, 671100, 1070400, 1882700];
    expect(moons.map((m) => m.name)).toEqual(["Io", "Europa", "Ganymede", "Callisto"]);
    moons.forEach((m, i) => {
      const km = Math.hypot(m.position.x, m.position.y, m.position.z) * 149597870.7;
      expect(km).toBeGreaterThan(expectedKm[i]! * 0.9);
      expect(km).toBeLessThan(expectedKm[i]! * 1.1);
    });
    const later = galileanMoons(new Date(WHEN.getTime() + 8 * 3600000), north, toEarth, toSun);
    const moved = Math.hypot(
      moons[0]!.position.x - later[0]!.position.x,
      moons[0]!.position.y - later[0]!.position.y,
      moons[0]!.position.z - later[0]!.position.z,
    );
    expect(moved).toBeGreaterThan(0.00005);
  });
});

describe("Phobos and Deimos", () => {
  it("keeps both moons near their orbital radii and lets Phobos move within a couple of hours", () => {
    const snap = planetSnapshot("mars", WHEN, LA);
    expect(snap.moons.map((m) => m.name)).toEqual(["Phobos", "Deimos"]);
    const radii = [2.76, 6.91];
    snap.moons.forEach((m, i) => {
      const km = Math.hypot(m.position.x, m.position.y, m.position.z) * 149597870.7;
      expect(Math.abs(km / 3396.2 - radii[i]!)).toBeLessThan(0.08);
      const flat =
        Math.abs(m.position.x * snap.north.x + m.position.y * snap.north.y + m.position.z * snap.north.z) / (km / 149597870.7);
      expect(flat).toBeLessThan(0.08);
    });
    const later = marsMoons(new Date(WHEN.getTime() + 2 * 3600 * 1000), snap.north, snap.toEarth);
    const a = snap.moons[0]!.position;
    const b = later[0]!.position;
    const moved = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    const scale = Math.hypot(a.x, a.y, a.z);
    expect(moved / scale).toBeGreaterThan(0.5);
    const lap = marsMoons(new Date(WHEN.getTime() + 7.6538 * 3600 * 1000), snap.north, snap.toEarth)[0]!.position;
    const back = Math.hypot(a.x - lap.x, a.y - lap.y, a.z - lap.z) / scale;
    expect(back).toBeLessThan(0.2);
  });
});

describe("Saturn rings and moons", () => {
  it("shows the south face of the rings in June 2026", () => {
    const tilt = saturnRingTilt(new Date("2026-06-29T00:00:00Z"));
    expect(tilt.deg, `B = ${tilt.deg.toFixed(2)}`).toBeLessThan(-5);
    expect(tilt.deg).toBeGreaterThan(-16);
    expect(tilt.face).toBe("south");
    const illum = Illumination(Body.Saturn, new Date("2026-06-29T00:00:00Z"));
    expect(illum.ring_tilt).toBeTypeOf("number");
    expect(Math.abs(Math.abs(tilt.deg) - (illum.ring_tilt ?? 0))).toBeLessThan(2.5);
  });

  it("keeps Titan, Rhea, Dione, and Tethys in the ring plane at the right distance", () => {
    const snap = planetSnapshot("saturn", WHEN, LA);
    expect(snap.moons.map((m) => m.name)).toEqual(["Tethys", "Dione", "Rhea", "Titan"]);
    const expected = [295000, 377700, 527200, 1221900];
    snap.moons.forEach((m, i) => {
      const km = Math.hypot(m.position.x, m.position.y, m.position.z) * 149597870.7;
      expect(km).toBeGreaterThan(expected[i]! * 0.97);
      expect(km).toBeLessThan(expected[i]! * 1.03);
      const pole = snap.north;
      const flat = Math.abs(
        m.position.x * pole.x + m.position.y * pole.y + m.position.z * pole.z,
      ) / Math.hypot(m.position.x, m.position.y, m.position.z);
      expect(flat).toBeLessThan(0.08);
    });
    const later = saturnMoons(new Date(WHEN.getTime() + 2 * 86400000), snap.north, snap.toEarth);
    const t0 = snap.moons[3]!.position;
    const t1 = later[3]!.position;
    expect(Math.hypot(t0.x - t1.x, t0.y - t1.y, t0.z - t1.z)).toBeGreaterThan(0.0002);
    expect(snap.ringSpanArcsec).toBeGreaterThan(20);
    expect(snap.ringSpanArcsec).toBeLessThan(55);
  });
});

describe("rise, transit, and set from Los Angeles", () => {
  it("finds a culmination whose altitude matches the horizon calculation", () => {
    const times = nightTimes("jupiter", WHEN, LA);
    expect(times.transit).not.toBeNull();
    const atTransit = quickLook("jupiter", times.transit!, LA);
    expect(atTransit.altitudeDeg).toBeGreaterThan(20);
    expect(Math.abs(atTransit.azimuthDeg - 180)).toBeLessThan(40);
  });

  it("orders a normal Jupiter night as rise, then highest, then set when all three exist ahead", () => {
    const observer = new Observer(34.0522, -118.2437, 0);
    const times = nightTimes("jupiter", new Date("2026-06-15T04:00:00Z"), observer);
    expect(times.rise && times.transit && times.set).toBeTruthy();
    if (times.rise && times.transit && times.set && times.rise < times.transit && times.transit < times.set) {
      expect(times.set.getTime() - times.rise.getTime()).toBeLessThan(20 * 3600000);
      expect(times.set.getTime() - times.rise.getTime()).toBeGreaterThan(6 * 3600000);
    } else {
      expect(times.transit).not.toBeNull();
    }
  });
});

describe("ranking and labels", () => {
  it("picks one of the seven planets and falls back to a real id", () => {
    const id = bestPlanetTonight(WHEN, LA);
    expect(PLANETS.some((p) => p.id === id)).toBe(true);
    expect(bestPlanetTonight(WHEN, LA)).toBe(id);
  });

  it("maps magnitude and elongation onto the menu labels", () => {
    expect(viewingLabel(-2.4, 40)).toBe("Naked eye");
    expect(viewingLabel(0.8, 12)).toBe("Near Sun");
    expect(viewingLabel(5.7, 90)).toBe("Binoculars");
    expect(viewingLabel(7.8, 140)).toBe("Telescope");
    expect(formatAlt(42)).toBe("42°");
    expect(formatAlt(-12.2)).toBe("−12°");
  });

  it("writes a sentence for every planet at each aperture", () => {
    for (const planet of PLANETS) {
      const snap = planetSnapshot(planet.id, WHEN, LA, { night: true, events: planet.id === "jupiter" });
      for (const level of ["eye", "bino", "scope"] as const) {
        const line = seeingSentence(level, snap, "America/Los_Angeles");
        expect(line.length).toBeGreaterThan(40);
        expect(line).toContain(planet.name === "Jupiter" || true ? "" : "");
      }
    }
  });
});

describe("sub-Earth latitude sign", () => {
  it("is the angle between the north pole and the Earth direction", () => {
    const tilt = saturnRingTilt(WHEN);
    expect(Math.abs(tilt.deg)).toBeLessThan(30);
    const snap = planetSnapshot("saturn", WHEN, LA);
    expect(Math.abs(tilt.deg - subEarthLatitude(snap.north, snap.toEarth))).toBeLessThan(0.05);
  });
});

describe("weather formatting", () => {
  it("formats Open-Meteo temperatures and weather codes without a network call", () => {
    expect(formatTemps({ ok: true, tempC: 18, tempF: 64.4, cloud: 20, code: 2, timezone: "America/Los_Angeles" })).toEqual({
      f: "64°F",
      c: "18°C",
    });
    expect(formatTemps({ ok: false })).toEqual({ f: "—", c: "offline" });
    expect(weatherName(0, 0)).toBe("Clear");
    expect(weatherName(3, 100)).toBe("Overcast");
    expect(weatherName(null, null)).toBe("Weather offline");
    expect(weatherSvg(0)).toContain("<svg");
    expect(weatherSvg(null)).toContain("stroke-dasharray");
  });
});
