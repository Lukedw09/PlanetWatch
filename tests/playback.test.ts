import { describe, expect, it } from "vitest";
import { DEFAULT_LOCATION, makeObserver, planetSnapshot } from "../src/ephemeris";
import { PLAY_LIMIT_MS, SCRUB_HOURS, clampPlayOffset, formatOffset, scrubHoursFor } from "../src/playback";

describe("playback past a year", () => {
  it("lets play run past the scrub range and only stops at the safety limit", () => {
    const year = 400 * 86400000;
    expect(year).toBeGreaterThan(SCRUB_HOURS * 3600000);
    expect(clampPlayOffset(year)).toBe(year);
    expect(clampPlayOffset(PLAY_LIMIT_MS + 10)).toBe(PLAY_LIMIT_MS);
    expect(clampPlayOffset(-PLAY_LIMIT_MS - 10)).toBe(-PLAY_LIMIT_MS);
  });

  it("clamps only the slider display when the clock is past a year", () => {
    const past = 400 * 86400000 + 4 * 3600000;
    expect(scrubHoursFor(past)).toBe(SCRUB_HOURS);
    expect(scrubHoursFor(-past)).toBe(-SCRUB_HOURS);
    expect(scrubHoursFor(3 * 3600000)).toBeCloseTo(3);
  });

  it("formats offsets past 365 days in years", () => {
    expect(formatOffset(0)).toBe("now");
    expect(formatOffset(400 * 86400000 + 4 * 3600000)).toBe("+1y 35d");
    expect(formatOffset(-(366 * 86400000))).toBe("−1y 1d");
    expect(formatOffset(12 * 86400000 + 4 * 3600000)).toBe("+12d 4h");
  });

  it("still resolves opposition far from today", () => {
    const when = new Date("2028-01-15T00:00:00Z");
    const snap = planetSnapshot("jupiter", when, makeObserver(DEFAULT_LOCATION), { night: true });
    expect(snap.daysToOpposition == null || snap.daysToOpposition > 0).toBe(true);
    const venus = planetSnapshot("venus", when, makeObserver(DEFAULT_LOCATION), { night: true });
    expect(venus.daysToMaxElongation == null || Number.isFinite(venus.daysToMaxElongation)).toBe(true);
  });
});
