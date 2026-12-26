import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCATION,
  PLANETS,
  bestPlanetTonight,
  formatWhen,
  makeObserver,
  planetSnapshot,
  timezoneFor,
} from "../src/ephemeris";
import { cameraUp, readStoredView, zenithDirection } from "../src/orient";
import { observerZone, readStoredLocation } from "../src/place";

const WHEN = new Date("2026-12-26T08:00:00Z");
const LA = makeObserver(DEFAULT_LOCATION);

describe("startup resilience", () => {
  it("keeps a returning Los Angeles observer when no view preset has been saved yet", () => {
    const location = readStoredLocation({
      getItem: (key) =>
        key === "planetwatch.location"
          ? JSON.stringify({ name: "Los Angeles", lat: 34.0522, lon: -118.2437, elevation: 0 })
          : null,
    });
    expect(location).toMatchObject({ name: "Los Angeles", lat: 34.0522, lon: -118.2437 });
    expect(readStoredView({ getItem: () => null })).toBe("sky");
    expect(observerZone(location, null)).toBe("America/Los_Angeles");
  });

  it("falls back to Los Angeles for corrupt or legacy junk storage", () => {
    expect(readStoredLocation({ getItem: () => "[]" })).toEqual(DEFAULT_LOCATION);
    expect(readStoredLocation({ getItem: () => JSON.stringify({ lat: null, lon: -118 }) })).toEqual(DEFAULT_LOCATION);
    expect(readStoredView({ getItem: () => "North up" })).toBe("sky");
    expect(readStoredView({ getItem: () => "" })).toBe("sky");
  });

  it("builds a finite sky-up camera for every planet from Los Angeles", () => {
    const zenith = zenithDirection(WHEN, LA);
    expect([zenith.x, zenith.y, zenith.z].every(Number.isFinite)).toBe(true);
    for (const planet of PLANETS) {
      const snap = planetSnapshot(planet.id, WHEN, LA, { night: true, events: planet.id === "jupiter" });
      for (const preset of ["sky", "north", "sct", "mirror"] as const) {
        const up = cameraUp(preset, snap.toEarth, zenith, snap.north);
        expect([up.x, up.y, up.z].every(Number.isFinite), `${planet.id} ${preset}`).toBe(true);
      }
      expect(formatWhen(snap.rise, observerZone(DEFAULT_LOCATION, null))?.ut ?? "—").toBeTruthy();
    }
    expect(PLANETS.map((planet) => planet.id)).toEqual([
      "mercury",
      "venus",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
    ]);
  });

  it("returns a usable zone and clock for longitudes around the globe", () => {
    for (let lon = -180; lon <= 180; lon += 15) {
      const zone = timezoneFor(lon);
      expect(() => new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(WHEN)).not.toThrow();
      expect(formatWhen(WHEN, zone)?.ut).toBe("08:00 UT");
    }
    expect(timezoneFor(0)).toBe("Etc/GMT");
    expect(formatWhen(WHEN, "Not/AZone")?.ut).toBe("08:00 UT");
  });

  it("still picks a planet for polar and date-line observers", () => {
    for (const place of [
      { name: "Pole", lat: 90, lon: 0, elevation: 0 },
      { name: "South pole", lat: -90, lon: 180, elevation: 0 },
      { name: "Date line", lat: 0, lon: 180, elevation: 0 },
    ]) {
      const id = bestPlanetTonight(WHEN, makeObserver(place));
      expect(PLANETS.some((planet) => planet.id === id)).toBe(true);
    }
  });
});
