import { describe, expect, it } from "vitest";
import { DEFAULT_LOCATION, makeObserver } from "../src/ephemeris";
import { highlightRows } from "../src/copy";
import { listSignificantEvents } from "../src/events";
import { planetSnapshot } from "../src/ephemeris";

const WHEN = new Date("2026-12-21T21:54:00Z");
const LA = makeObserver(DEFAULT_LOCATION);

describe("significant events", () => {
  it("lists Jupiter moon events and Great Red Spot transits in chronological order", () => {
    const events = listSignificantEvents("jupiter", WHEN, LA);
    expect(events.length).toBeGreaterThan(8);
    for (let i = 1; i < events.length; i++) {
      expect(events[i]!.time.getTime()).toBeGreaterThanOrEqual(events[i - 1]!.time.getTime());
    }
    expect(events.some((event) => event.kind === "grs")).toBe(true);
    expect(events.some((event) => event.kind === "transit" || event.kind === "shadow")).toBe(true);
    expect(events.every((event) => event.time.getTime() >= WHEN.getTime() - 30_000)).toBe(true);
    expect(events.every((event) => event.time.getTime() <= WHEN.getTime() + 7 * 86400000 + 60_000)).toBe(true);
    const grs = events.filter((event) => event.kind === "grs");
    expect(grs.length).toBeGreaterThanOrEqual(10);
    expect(grs.length).toBeLessThanOrEqual(20);
  });

  it("computes Saturn and Mars moon phenomena without inventing GRS transits", () => {
    const saturn = listSignificantEvents("saturn", WHEN, LA);
    const mars = listSignificantEvents("mars", WHEN, LA);
    expect(saturn.every((event) => event.kind !== "grs")).toBe(true);
    expect(mars.every((event) => event.kind !== "grs")).toBe(true);
    expect(mars.some((event) => event.title.includes("Phobos"))).toBe(true);
    expect(saturn.length).toBeGreaterThan(0);
  });

  it("keeps the Jupiter readout free of the old inline GRS and moon-event rows", () => {
    const snap = planetSnapshot("jupiter", WHEN, LA, { night: true, events: true });
    const ids = highlightRows(snap, "America/Los_Angeles").map((row) => row.id);
    expect(ids).not.toContain("grs");
    expect(ids).not.toContain("moonevent");
  });
});
