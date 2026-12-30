import { Body } from "astronomy-engine";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCATION,
  makeObserver,
  planetSnapshot,
  searchGeocentricConjunction,
  searchGeocentricOpposition,
} from "../src/ephemeris";
import { listSignificantEvents } from "../src/events";

/**
 * Reference instants for 30 Dec 2026 – 6 Jan 2027, plus the nearest rare events.
 *
 * Jupiter moon times: Project Pluto Guide 9.1 table (projectpluto.com/jevent.htm)
 * and astro.vanbuitenen.nl, cross-checked against JPL Horizons sat441 / jup365
 * planet-centered vectors with light-time. The owner's "Io occultation on Thursday
 * ~4 AM EST" matches Io's transit (Project Pluto: 31 Dec 2026 09:30 UT), not an occultation.
 * Occultation begins 30 Dec ~12:17 UT and ends ~14:35 UT, while Io is already in eclipse.
 *
 * Saturn: IGN Sky Atlas 2026 (TASS 1.7; the atlas notes those times can be slightly off)
 * for Dione transit 30 Dec 16:52 UT and Tethys occultation 17:43 UT. Eclipse ingress
 * is pinned to Horizons because the IGN Tethys eclipse (18:43 UT) disagrees with the
 * Horizons umbra crossing (18:36:46 UT).
 *
 * Mars: Phobos eclipse from Horizons MAR099, 30 Dec 2026 18:06:04 UT.
 * GRS: TheSkyLive transit table, 30 Dec 2026 16:03 UT.
 * Venus: greatest western elongation from Horizons DE441 light-time vectors,
 * 3 Jan 2027 17:57:49 UT (NAOJ lists 18:00 UT).
 * Mercury: geocentric superior conjunction from Horizons ObsEcLon, 1 Jan 2027 17:07:31 UT.
 * Jupiter opposition: Horizons ObsEcLon, 11 Feb 2027 00:28:48 UT (NAOJ 00:29 UT).
 */

const LA = makeObserver(DEFAULT_LOCATION);
const FROM = new Date("2026-12-30T11:16:00Z");
const TWO_MIN = 2 * 60 * 1000;
const GRS_SLACK = 8 * 60 * 1000;

function eventTime(planet: "mercury" | "venus" | "mars" | "jupiter" | "saturn", title: string, after = FROM): Date {
  const events = listSignificantEvents(planet, after, LA);
  const found = events.find((event) => event.title === title && event.time.getTime() >= after.getTime() - 1000);
  if (!found) throw new Error(`Missing ${planet} event ${title}`);
  return found.time;
}

function expectNear(actual: Date, iso: string, slack = TWO_MIN): void {
  const err = Math.abs(actual.getTime() - Date.parse(iso));
  expect(err, `${actual.toISOString()} vs ${iso}, off by ${(err / 60000).toFixed(2)} min`).toBeLessThanOrEqual(slack);
}

describe("significant events against published and Horizons times", () => {
  it("places Jupiter moon events within two minutes of the reference", () => {
    expectNear(eventTime("jupiter", "Io eclipse begins"), "2026-12-30T11:20:53Z");
    expectNear(eventTime("jupiter", "Io occultation begins"), "2026-12-30T12:16:52Z");
    expectNear(eventTime("jupiter", "Io shadow transit begins"), "2026-12-31T08:35:00Z");
    expectNear(eventTime("jupiter", "Io transit begins"), "2026-12-31T09:30:00Z");
    expectNear(eventTime("jupiter", "Europa eclipse begins"), "2026-12-31T08:40:00Z");
    expectNear(eventTime("jupiter", "Ganymede transit begins"), "2026-12-31T12:47:00Z");
    expectNear(eventTime("jupiter", "Callisto eclipse begins"), "2027-01-05T08:47:00Z");
  });

  it("keeps the Great Red Spot transit within the drifting-longitude uncertainty", () => {
    expectNear(eventTime("jupiter", "Great Red Spot transit"), "2026-12-30T16:03:00Z", GRS_SLACK);
  });

  it("shows Io on the disk, with its shadow, at the Thursday transit rather than beside the planet", () => {
    // 31 Dec 2026 10:17 UT is 5:17 AM EST, the instant in the bug report.
    const snap = planetSnapshot("jupiter", new Date("2026-12-31T10:17:00Z"), LA);
    const io = snap.moons.find((moon) => moon.name === "Io");
    expect(io?.onDisk).toBe(true);
    expect(io?.shadowOnDisk).toBe(true);
    expect(io?.occulted).toBe(false);
  });

  it("hides Io behind the disk during the 30 Dec occultation", () => {
    const snap = planetSnapshot("jupiter", new Date("2026-12-30T13:30:00Z"), LA);
    const io = snap.moons.find((moon) => moon.name === "Io");
    expect(io?.occulted).toBe(true);
    expect(io?.onDisk).toBe(false);
    expect(io!.frontAu).toBeLessThan(0);
  });

  it("places Saturn moon events within two minutes of the reference", () => {
    expectNear(eventTime("saturn", "Dione transit begins"), "2026-12-30T16:52:00Z");
    expectNear(eventTime("saturn", "Tethys occultation begins"), "2026-12-30T17:43:00Z");
    expectNear(eventTime("saturn", "Tethys eclipse begins"), "2026-12-30T18:36:46Z");
    expectNear(eventTime("saturn", "Tethys transit begins"), "2026-12-31T16:23:00Z");
  });

  it("places the Phobos eclipse within two minutes of Horizons", () => {
    expectNear(eventTime("mars", "Phobos eclipse begins"), "2026-12-30T18:06:04Z");
  });

  it("places Venus greatest western elongation within two minutes of Horizons", () => {
    const events = listSignificantEvents("venus", FROM, LA);
    const elong = events.find((event) => event.kind === "elongation");
    expect(elong?.title).toBe("Greatest western elongation");
    expectNear(elong!.time, "2027-01-03T17:57:49Z");
  });

  it("places Mercury superior conjunction within two minutes of Horizons", () => {
    expectNear(eventTime("mercury", "Superior conjunction"), "2027-01-01T17:07:31Z");
    const direct = searchGeocentricConjunction(Body.Mercury, FROM, true);
    expectNear(direct, "2027-01-01T17:07:31Z");
  });

  it("places Jupiter opposition within two minutes of Horizons", () => {
    const time = searchGeocentricOpposition(Body.Jupiter, new Date("2027-02-01T00:00:00Z"));
    expectNear(time, "2027-02-11T00:28:48Z");
  });

  it("lists no Uranus or Neptune events in a week that contains neither opposition nor conjunction", () => {
    expect(listSignificantEvents("uranus", FROM, LA)).toEqual([]);
    expect(listSignificantEvents("neptune", FROM, LA)).toEqual([]);
  });
});
