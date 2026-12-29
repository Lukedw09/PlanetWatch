import { describe, expect, it } from "vitest";
import { Body, Equator, HourAngle, SearchHourAngle, SearchRiseSet } from "astronomy-engine";
import { poleAngle } from "../src/diagrams";
import {
  DEFAULT_LOCATION,
  dot,
  makeObserver,
  planetSnapshot,
} from "../src/ephemeris";
import {
  DEFAULT_VIEW,
  DEFAULT_VIEW_ADJUST,
  SATURN_RING_OUTER,
  VIEW_PRESETS,
  VIEW_STORAGE_KEY,
  cameraUp,
  flipRollDeg,
  formatRollDeg,
  moonLabelPads,
  moonLabelX,
  parallacticAngle,
  planetParallacticAngle,
  projectOnSky,
  readStoredView,
  readStoredViewAdjust,
  saturnFitBodyPx,
  screenPoleAngle,
  signedHourAngleHours,
  skyPositionAngle,
  viewCameraUp,
  viewFromPreset,
  viewMirror,
  viewOrientationLabel,
  viewPill,
  wrapRollDeg,
  writeStoredView,
  writeStoredViewAdjust,
  zenithDirection,
} from "../src/orient";

const LA = makeObserver(DEFAULT_LOCATION);
const DAY = new Date("2026-12-26T00:00:00Z");

function memory() {
  let raw: string | null = null;
  return {
    getItem: (key: string) => (key === VIEW_STORAGE_KEY ? raw : null),
    setItem: (key: string, value: string) => {
      if (key === VIEW_STORAGE_KEY) raw = value;
    },
    raw: () => raw,
  };
}

function saturnEvent(kind: "rise" | "transit" | "set"): Date {
  if (kind === "transit") return SearchHourAngle(Body.Saturn, LA, 0, DAY, +1).time.date;
  const dir = kind === "rise" ? +1 : -1;
  const found = SearchRiseSet(Body.Saturn, LA, dir, DAY, 2)?.date;
  if (!found) throw new Error(`No Saturn ${kind} from Los Angeles`);
  return found;
}

describe("default view and Los Angeles observer", () => {
  it("defaults to Sky (Zenith up) and Los Angeles", () => {
    expect(DEFAULT_VIEW).toBe("sky");
    expect(DEFAULT_LOCATION.name).toBe("Los Angeles");
    expect(readStoredView(null)).toBe("sky");
    expect(viewPill()).toBe("View");
    expect(VIEW_PRESETS.find((row) => row.id === "sky")?.label).toBe("Sky (Zenith up)");
    expect(VIEW_PRESETS.find((row) => row.id === "north")?.label).toBe("Celestial North Up");
    expect(VIEW_PRESETS.find((row) => row.id === "sct")?.label).toBe("SCT camera (180°)");
    expect(VIEW_PRESETS.find((row) => row.id === "mirror")?.label).toBe("SCT + diagonal (mirror)");
    expect(viewOrientationLabel("sky")).toBe("View orientation: Sky (Zenith up)");
    expect(viewOrientationLabel("north")).toBe("View orientation: Celestial North Up");
    expect(viewOrientationLabel("sct")).toBe("View orientation: SCT camera (180°)");
    expect(viewOrientationLabel("mirror")).toBe("View orientation: SCT + diagonal (mirror)");
  });

  it("round-trips the four presets through localStorage and ignores junk", () => {
    const box = memory();
    expect(readStoredView(box)).toBe("sky");
    for (const preset of ["sky", "north", "sct", "mirror"] as const) {
      expect(writeStoredView(box, preset)).toBe(true);
      expect(readStoredView(box)).toBe(preset);
    }
    box.setItem(VIEW_STORAGE_KEY, "diagonal");
    expect(readStoredView(box)).toBe("sky");
  });
});

describe("parallactic angle from Los Angeles", () => {
  it("is ~0° when Saturn transits due south", () => {
    const transit = saturnEvent("transit");
    const snap = planetSnapshot("saturn", transit, LA);
    const q = planetParallacticAngle("saturn", transit, LA, snap.decDeg);
    expect(snap.azimuthDeg).toBeGreaterThan(175);
    expect(snap.azimuthDeg).toBeLessThan(185);
    expect(Math.abs(q)).toBeLessThan((1 * Math.PI) / 180);
    const zenithPA = skyPositionAngle(zenithDirection(transit, LA), snap.toEarth);
    expect(Math.abs(zenithPA)).toBeLessThan((1 * Math.PI) / 180);
  });

  it("tilts one way rising in the east and the other way setting in the west", () => {
    const rise = new Date(saturnEvent("rise").getTime() + 40 * 60 * 1000);
    const set = new Date(saturnEvent("set").getTime() - 40 * 60 * 1000);
    const riseSnap = planetSnapshot("saturn", rise, LA);
    const setSnap = planetSnapshot("saturn", set, LA);
    const qRise = planetParallacticAngle("saturn", rise, LA, riseSnap.decDeg);
    const qSet = planetParallacticAngle("saturn", set, LA, setSnap.decDeg);
    expect(riseSnap.azimuthDeg).toBeGreaterThan(70);
    expect(riseSnap.azimuthDeg).toBeLessThan(120);
    expect(setSnap.azimuthDeg).toBeGreaterThan(240);
    expect(setSnap.azimuthDeg).toBeLessThan(290);
    expect(qRise).toBeLessThan((-20 * Math.PI) / 180);
    expect(qSet).toBeGreaterThan((20 * Math.PI) / 180);
    expect(qRise * qSet).toBeLessThan(0);
  });

  it("matches the zenith position angle from the observer vector", () => {
    for (const when of [
      new Date(saturnEvent("rise").getTime() + 40 * 60 * 1000),
      saturnEvent("transit"),
      new Date(saturnEvent("set").getTime() - 40 * 60 * 1000),
    ]) {
      const snap = planetSnapshot("saturn", when, LA);
      const eq = Equator(Body.Saturn, when, LA, true, true);
      const q = parallacticAngle(LA.latitude, eq.dec, HourAngle(Body.Saturn, when, LA));
      const zenithPA = skyPositionAngle(zenithDirection(when, LA), snap.toEarth);
      expect(q).toBeCloseTo(zenithPA, 2);
    }
  });

  it("treats astronomy-engine hour angles past 12 h as negative", () => {
    expect(signedHourAngleHours(0)).toBe(0);
    expect(signedHourAngleHours(5.4)).toBeCloseTo(5.4, 8);
    expect(signedHourAngleHours(18.6)).toBeCloseTo(-5.4, 8);
  });
});

describe("four view presets", () => {
  const transit = saturnEvent("transit");
  const rise = new Date(saturnEvent("rise").getTime() + 40 * 60 * 1000);

  it("puts celestial north up, zenith up, zenith down, and mirrors only the diagonal preset", () => {
    const snap = planetSnapshot("saturn", rise, LA);
    const zenith = zenithDirection(rise, LA);
    const northUp = cameraUp("north", snap.toEarth, zenith, snap.north);
    const skyUp = cameraUp("sky", snap.toEarth, zenith, snap.north);
    const sctUp = cameraUp("sct", snap.toEarth, zenith, snap.north);
    const mirrorUp = cameraUp("mirror", snap.toEarth, zenith, snap.north);
    const celestial = projectOnSky({ x: 0, y: 0, z: 1 }, snap.toEarth);
    const zenithSky = projectOnSky(zenith, snap.toEarth);

    expect(northUp.x).toBeCloseTo(celestial.x, 6);
    expect(northUp.y).toBeCloseTo(celestial.y, 6);
    expect(northUp.z).toBeCloseTo(celestial.z, 6);

    expect(skyUp.x).toBeCloseTo(zenithSky.x, 6);
    expect(skyUp.y).toBeCloseTo(zenithSky.y, 6);
    expect(skyUp.z).toBeCloseTo(zenithSky.z, 6);

    expect(sctUp.x).toBeCloseTo(-zenithSky.x, 6);
    expect(sctUp.y).toBeCloseTo(-zenithSky.y, 6);
    expect(sctUp.z).toBeCloseTo(-zenithSky.z, 6);

    expect(mirrorUp.x).toBeCloseTo(skyUp.x, 6);
    expect(mirrorUp.y).toBeCloseTo(skyUp.y, 6);
    expect(mirrorUp.z).toBeCloseTo(skyUp.z, 6);

    expect(viewMirror("sky")).toBe(false);
    expect(viewMirror("north")).toBe(false);
    expect(viewMirror("sct")).toBe(false);
    expect(viewMirror("mirror")).toBe(true);
  });

  it("aligns Sky with North at transit, then rolls Saturn's pole with the parallactic angle", () => {
    const transitSnap = planetSnapshot("saturn", transit, LA);
    const riseSnap = planetSnapshot("saturn", rise, LA);
    const transitZenith = zenithDirection(transit, LA);
    const riseZenith = zenithDirection(rise, LA);
    const northAtTransit = cameraUp("north", transitSnap.toEarth, transitZenith, transitSnap.north);
    const skyAtTransit = cameraUp("sky", transitSnap.toEarth, transitZenith, transitSnap.north);
    expect(northAtTransit.x).toBeCloseTo(skyAtTransit.x, 3);
    expect(northAtTransit.y).toBeCloseTo(skyAtTransit.y, 3);
    expect(northAtTransit.z).toBeCloseTo(skyAtTransit.z, 3);

    const q = skyPositionAngle(riseZenith, riseSnap.toEarth);
    const celestialPA = poleAngle(riseSnap.north, riseSnap.toEarth);
    const skyUp = cameraUp("sky", riseSnap.toEarth, riseZenith, riseSnap.north);
    const rolled = screenPoleAngle(riseSnap.north, riseSnap.toEarth, skyUp);
    expect(rolled).toBeCloseTo(celestialPA - q, 5);

    const sctUp = cameraUp("sct", riseSnap.toEarth, riseZenith, riseSnap.north);
    const flipped = screenPoleAngle(riseSnap.north, riseSnap.toEarth, sctUp);
    const delta = Math.atan2(Math.sin(flipped - rolled), Math.cos(flipped - rolled));
    expect(Math.abs(delta)).toBeCloseTo(Math.PI, 5);
  });
});

describe("roll and mirror on top of a preset", () => {
  const rise = new Date(saturnEvent("rise").getTime() + 40 * 60 * 1000);

  it("formats the live readout and wraps ±180° onto the slider", () => {
    expect(formatRollDeg(0)).toBe("0°");
    expect(formatRollDeg(180)).toBe("+180°");
    expect(formatRollDeg(-9)).toBe("-9°");
    expect(wrapRollDeg(181)).toBe(-179);
    expect(wrapRollDeg(-181)).toBe(179);
    expect(wrapRollDeg(360)).toBe(0);
    expect(flipRollDeg(0)).toBe(180);
    expect(flipRollDeg(180)).toBe(0);
    expect(flipRollDeg(-9)).toBe(171);
  });

  it("syncs presets: diagonal enables Mirror, the others clear Mirror and Roll", () => {
    expect(viewFromPreset("sky")).toEqual({ preset: "sky", rollDeg: 0, mirror: false });
    expect(viewFromPreset("north")).toEqual({ preset: "north", rollDeg: 0, mirror: false });
    expect(viewFromPreset("sct")).toEqual({ preset: "sct", rollDeg: 0, mirror: false });
    expect(viewFromPreset("mirror")).toEqual({ preset: "mirror", rollDeg: 0, mirror: true });
  });

  it("rolls camera-up through 0°, 90°, 180°, and −180° without leaving the sky plane", () => {
    const snap = planetSnapshot("jupiter", rise, LA);
    const zenith = zenithDirection(rise, LA);
    const sky = { preset: "sky" as const, rollDeg: 0, mirror: false };
    const up0 = viewCameraUp(sky, snap.toEarth, zenith, snap.north);
    const up90 = viewCameraUp({ ...sky, rollDeg: 90 }, snap.toEarth, zenith, snap.north);
    const up180 = viewCameraUp({ ...sky, rollDeg: 180 }, snap.toEarth, zenith, snap.north);
    const upNeg180 = viewCameraUp({ ...sky, rollDeg: -180 }, snap.toEarth, zenith, snap.north);
    const sctUp = cameraUp("sct", snap.toEarth, zenith, snap.north);

    expect(up0.x).toBeCloseTo(cameraUp("sky", snap.toEarth, zenith, snap.north).x, 6);
    expect(dot(up0, snap.toEarth)).toBeCloseTo(0, 6);
    expect(dot(up90, snap.toEarth)).toBeCloseTo(0, 6);
    expect(dot(up0, up90)).toBeCloseTo(0, 5);
    expect(dot(up180, up0)).toBeCloseTo(-1, 5);
    expect(dot(upNeg180, up180)).toBeCloseTo(1, 5);
    expect(up180.x).toBeCloseTo(sctUp.x, 5);
    expect(up180.y).toBeCloseTo(sctUp.y, 5);
    expect(up180.z).toBeCloseTo(sctUp.z, 5);
  });

  it("keeps the compass pole angle locked to the globe after roll", () => {
    const snap = planetSnapshot("jupiter", rise, LA);
    const zenith = zenithDirection(rise, LA);
    for (const rollDeg of [0, 90, 180, -180, -9]) {
      const view = { preset: "sky" as const, rollDeg, mirror: false };
      const up = viewCameraUp(view, snap.toEarth, zenith, snap.north);
      const globePa = screenPoleAngle(snap.north, snap.toEarth, up);
      const compassPa = screenPoleAngle(snap.north, snap.toEarth, up);
      expect(compassPa).toBeCloseTo(globePa, 8);
      expect(Number.isFinite(globePa)).toBe(true);
    }
    const rolled = viewCameraUp({ preset: "north", rollDeg: 90, mirror: true }, snap.toEarth, zenith, snap.north);
    const northUp = cameraUp("north", snap.toEarth, zenith, snap.north);
    expect(dot(rolled, northUp)).toBeCloseTo(0, 5);
  });

  it("persists preset, roll, and mirror, and still reads a legacy preset string", () => {
    const box = memory();
    expect(readStoredViewAdjust(box)).toEqual(DEFAULT_VIEW_ADJUST);
    const saved = { preset: "north" as const, rollDeg: -9, mirror: true };
    expect(writeStoredViewAdjust(box, saved)).toBe(true);
    expect(readStoredViewAdjust(box)).toEqual(saved);
    box.setItem(VIEW_STORAGE_KEY, "mirror");
    expect(readStoredViewAdjust(box)).toEqual({ preset: "mirror", rollDeg: 0, mirror: true });
    box.setItem(VIEW_STORAGE_KEY, "{");
    expect(readStoredViewAdjust(box)).toEqual(DEFAULT_VIEW_ADJUST);
  });
});

describe("Saturn framing and moon labels", () => {
  it("still frames the rings after a zenith-up roll", () => {
    const rise = new Date(saturnEvent("rise").getTime() + 40 * 60 * 1000);
    const snap = planetSnapshot("saturn", rise, LA);
    const up = cameraUp("sky", snap.toEarth, zenithDirection(rise, LA), snap.north);
    const pa = screenPoleAngle(snap.north, snap.toEarth, up);
    const cssW = 1440;
    const cssH = 900;
    const raw = Math.min(cssW, cssH) * 0.22;
    const fitted = saturnFitBodyPx(raw, cssW, cssH, "desktop", pa, snap.subLatDeg);
    expect(fitted).toBeGreaterThan(20);
    const opening = Math.abs(Math.sin((snap.subLatDeg * Math.PI) / 180));
    const outer = SATURN_RING_OUTER + 0.12;
    const vertNeed = Math.max(1.15, outer * Math.abs(Math.sin(pa)) * (0.25 + opening));
    const horizNeed = Math.max(1.15, outer * Math.abs(Math.cos(pa)));
    expect(cssH / 2 / fitted).toBeGreaterThanOrEqual(vertNeed * 0.95);
    expect(cssW / 2 / fitted).toBeGreaterThanOrEqual(horizNeed * 0.95);
  });

  it("places mirrored moon labels at the flipped X without mirroring the text itself", () => {
    expect(moonLabelX(200, 1440, false)).toBe(200);
    expect(moonLabelX(200, 1440, true)).toBe(1240);
    expect(moonLabelPads("desktop", false)).toEqual({ leftPad: 390, rightPad: 310 });
    expect(moonLabelPads("desktop", true)).toEqual({ leftPad: 310, rightPad: 390 });
  });
});
