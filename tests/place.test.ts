import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCATION,
  compass,
  formatWhen,
  makeObserver,
  nightTimes,
  quickLook,
  timezoneFor,
} from "../src/ephemeris";
import {
  PRESET_PLACES,
  choicesFromHits,
  formatLatLon,
  geocodeChoiceLabel,
  locationFromCoordinateText,
  observerZone,
  parseDegrees,
  parseGeocodeResponse,
  placeFromGeocode,
  presetChoices,
  coordNumber,
  readStoredLocation,
  searchCities,
  selectLocation,
  writeStoredLocation,
  type GeocodeFetch,
} from "../src/place";

const WHEN = new Date("2026-12-21T21:54:00Z");

function memory() {
  let raw: string | null = null;
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
    raw: () => raw,
  };
}

function zoneAbbrev(date: Date, timeZone: string): string {
  return (
    new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? ""
  );
}

function skyGap(aAlt: number, aAz: number, bAlt: number, bAz: number): number {
  let daz = Math.abs(aAz - bAz) % 360;
  if (daz > 180) daz = 360 - daz;
  return Math.hypot(aAlt - bAlt, daz);
}

describe("default location", () => {
  it("stays Los Angeles when this device has no saved place", () => {
    expect(readStoredLocation(null)).toEqual(DEFAULT_LOCATION);
    expect(readStoredLocation({ getItem: () => null })).toEqual(DEFAULT_LOCATION);
    expect(readStoredLocation({ getItem: () => "{oops" })).toEqual(DEFAULT_LOCATION);
    expect(readStoredLocation({ getItem: () => "null" })).toEqual(DEFAULT_LOCATION);
    expect(readStoredLocation({ getItem: () => JSON.stringify({ lat: 120, lon: 0, name: "Nope" }) })).toEqual(
      DEFAULT_LOCATION,
    );
    expect(coordNumber("34.0522")).toBeCloseTo(34.0522, 4);
    expect(
      readStoredLocation({
        getItem: () => JSON.stringify({ name: "Los Angeles", lat: "34.0522", lon: "-118.2437", elevation: "12" }),
      }),
    ).toEqual({ name: "Los Angeles", lat: 34.0522, lon: -118.2437, elevation: 12 });
    expect(readStoredLocation({ getItem: () => JSON.stringify({ lat: "nope", lon: -118 }) })).toEqual(DEFAULT_LOCATION);
    expect(observerZone(DEFAULT_LOCATION, null)).toBe("America/Los_Angeles");
    expect(PRESET_PLACES[0]).toMatchObject({
      name: "Los Angeles",
      lat: 34.0522,
      lon: -118.2437,
      timezone: "America/Los_Angeles",
    });
    expect(PRESET_PLACES.map((place) => place.name)).toEqual([
      "Los Angeles",
      "New York",
      "London",
      "Tokyo",
      "Sydney",
      "Luxor",
    ]);
  });
});

describe("location parsing and formatting", () => {
  it("parses a city search, a coordinate pair, and a saved place", async () => {
    const hits = parseGeocodeResponse({
      results: [
        {
          name: "Tokyo",
          country: "Japan",
          admin1: "Tokyo",
          latitude: 35.6895,
          longitude: 139.6917,
          elevation: 44,
          timezone: "Asia/Tokyo",
        },
        { name: "Broken" },
        { name: "Too far", latitude: 120, longitude: 0 },
        { name: "Bad zone", latitude: 1, longitude: 2, timezone: "Not/AZone" },
      ],
    });
    expect(hits).toHaveLength(2);
    const tokyo = placeFromGeocode(hits[0]!, hits);
    expect(tokyo).toMatchObject({
      name: "Tokyo, Japan",
      lat: 35.6895,
      lon: 139.6917,
      elevation: 44,
      timezone: "Asia/Tokyo",
    });
    expect(placeFromGeocode(hits[1]!)?.timezone).toBeUndefined();
    expect(choicesFromHits(hits).map((choice) => choice.label)).toEqual(["Tokyo, Japan", "Bad zone"]);

    const fetchImpl: GeocodeFetch = async (url) => {
      expect(url.startsWith("https://geocoding-api.open-meteo.com/v1/search?")).toBe(true);
      expect(url).toContain("name=S%C3%A3o%20Paulo");
      expect(url).toContain("count=6");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [
            {
              name: "São Paulo",
              country: "Brazil",
              admin1: "São Paulo",
              latitude: -23.5475,
              longitude: -46.6361,
              timezone: "America/Sao_Paulo",
            },
          ],
        }),
      };
    };
    const found = await searchCities("São Paulo", fetchImpl);
    expect(found.map((hit) => placeFromGeocode(hit, found)?.timezone)).toEqual(["America/Sao_Paulo"]);
    await expect(searchCities("  a ", fetchImpl)).resolves.toEqual([]);
    const down: GeocodeFetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
    await expect(searchCities("Sydney", down)).rejects.toThrow(/503/);

    const springs = [
      { name: "Springfield", country: "United States", admin1: "Illinois", latitude: 39.78, longitude: -89.65 },
      { name: "Springfield", country: "United States", admin1: "Massachusetts", latitude: 42.1, longitude: -72.58 },
    ];
    expect(springs.map((hit) => geocodeChoiceLabel(hit, springs))).toEqual([
      "Springfield, Illinois, United States",
      "Springfield, Massachusetts, United States",
    ]);

    expect(parseDegrees("33.8688 S", 90)).toBeCloseTo(-33.8688, 4);
    expect(parseDegrees("151.2093 E", 180)).toBeCloseTo(151.2093, 4);
    expect(parseDegrees("91", 90)).toBeNull();
    expect(selectLocation({ name: "Nope", lat: 95, lon: 10, elevation: 0 })).toBeNull();

    const typed = locationFromCoordinateText("35.6895, 139.6917");
    expect(typed?.name).toBe(formatLatLon(35.6895, 139.6917));
    expect(typed?.timezone).toBeUndefined();
    expect(locationFromCoordinateText("33.8688 S, 151.2093 E")).toMatchObject({
      lat: -33.8688,
      lon: 151.2093,
    });
    expect(locationFromCoordinateText("25.6872 N 32.6396 E")?.name).toBe("25.687°N  32.640°E");
    expect(locationFromCoordinateText("91, 0")).toBeNull();
    expect(locationFromCoordinateText("not a place")).toBeNull();

    expect(presetChoices("tok").map((choice) => choice.location.timezone)).toEqual(["Asia/Tokyo"]);
    expect(presetChoices("zz").map((choice) => choice.label)).toEqual([]);

    const store = memory();
    expect(writeStoredLocation(store, tokyo!)).toBe(true);
    expect(readStoredLocation(store)).toEqual(tokyo);
    expect(writeStoredLocation({ setItem: () => { throw new Error("full"); } }, tokyo!)).toBe(false);
    const legacy = readStoredLocation({
      getItem: () => JSON.stringify({ name: "Your location", lat: 51.5, lon: -0.12, elevation: 15 }),
    });
    expect(legacy).toEqual({ name: "Your location", lat: 51.5, lon: -0.12, elevation: 15 });
    const badZone = readStoredLocation({
      getItem: () => JSON.stringify({ name: "Cairo", lat: 30.0444, lon: 31.2357, elevation: 20, timezone: "Not a zone" }),
    });
    expect(badZone.timezone).toBeUndefined();
    expect(observerZone(badZone, null)).toBe(timezoneFor(31.2357));
    expect(observerZone(badZone, "Africa/Cairo")).toBe("Africa/Cairo");
    expect(observerZone(tokyo!, "America/Los_Angeles")).toBe("Asia/Tokyo");
  });
});

describe("switching the observer", () => {
  it("recomputes altitude, azimuth, and local time beside UT for the picked city", () => {
    const tokyo = selectLocation(PRESET_PLACES.find((place) => place.name === "Tokyo")!);
    expect(tokyo?.timezone).toBe("Asia/Tokyo");
    const laLook = quickLook("jupiter", WHEN, makeObserver(DEFAULT_LOCATION));
    const tkLook = quickLook("jupiter", WHEN, makeObserver(tokyo!));
    expect(skyGap(laLook.altitudeDeg, laLook.azimuthDeg, tkLook.altitudeDeg, tkLook.azimuthDeg)).toBeGreaterThan(15);
    expect(compass(tkLook.azimuthDeg)).toMatch(/[NSEW]/);

    const laTimes = nightTimes("jupiter", WHEN, makeObserver(DEFAULT_LOCATION));
    const tkTimes = nightTimes("jupiter", WHEN, makeObserver(tokyo!));
    expect(laTimes.rise && laTimes.transit && laTimes.set).toBeTruthy();
    expect(tkTimes.rise && tkTimes.transit && tkTimes.set).toBeTruthy();
    expect(Math.abs(laTimes.transit!.getTime() - tkTimes.transit!.getTime())).toBeGreaterThan(30 * 60 * 1000);
    expect(Math.abs(laTimes.best!.getTime() - tkTimes.best!.getTime())).toBeGreaterThan(30 * 60 * 1000);

    const laClock = formatWhen(WHEN, observerZone(DEFAULT_LOCATION, null));
    const tkClock = formatWhen(WHEN, observerZone(tokyo!, "America/Los_Angeles"));
    expect(laClock?.ut).toBe("21:54 UT");
    expect(tkClock?.ut).toBe(laClock?.ut);
    expect(tkClock?.local).not.toBe(laClock?.local);
    expect(tkClock?.local).toContain(zoneAbbrev(WHEN, "Asia/Tokyo"));
    expect(laClock?.local).toContain(zoneAbbrev(WHEN, "America/Los_Angeles"));

    const home = selectLocation(PRESET_PLACES[0]!);
    expect(observerZone(home!, null)).toBe("America/Los_Angeles");
    expect(home).toMatchObject({ name: "Los Angeles", lat: 34.0522, lon: -118.2437 });

    const laUt = formatWhen(WHEN, "America/Los_Angeles")!.ut;
    for (const name of ["New York", "London", "Sydney", "Luxor"]) {
      const place = selectLocation(PRESET_PLACES.find((item) => item.name === name)!);
      const look = quickLook("jupiter", WHEN, makeObserver(place!));
      expect(Number.isFinite(look.altitudeDeg)).toBe(true);
      expect(look.azimuthDeg).toBeGreaterThanOrEqual(0);
      expect(look.azimuthDeg).toBeLessThan(360);
      const clock = formatWhen(WHEN, observerZone(place!, null));
      expect(clock?.ut).toBe(laUt);
      expect(clock?.local).not.toBe(laClock?.local);
      expect(clock?.local).toContain(zoneAbbrev(WHEN, place!.timezone!));
    }
  });
});
