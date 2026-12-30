import { describe, expect, it } from "vitest";
import { Body, SearchHourAngle, SearchRiseSet } from "astronomy-engine";
import {
  moonBarAxisForTilt,
  moonBarLayout,
  moonBarPlaneTiltDeg,
  type CompassView,
  type MoonBarAxis,
} from "../src/diagrams";
import { earthSnapshot } from "../src/earth";
import {
  DEFAULT_LOCATION,
  makeObserver,
  norm,
  planetSnapshot,
  skyAxes,
  type PlanetId,
  type PlanetSnapshot,
  type Vec3,
} from "../src/ephemeris";
import { sceneVector } from "../src/moons";
import { viewCameraUp, zenithDirection, type ViewAdjust } from "../src/orient";

const LA = makeObserver(DEFAULT_LOCATION);
const DAY = new Date("2026-12-26T00:00:00Z");
const CELESTIAL_NORTH: Vec3 = { x: 0, y: 0, z: 1 };

function compassView(snap: PlanetSnapshot, view: ViewAdjust): CompassView {
  return {
    up: viewCameraUp(view, snap.toEarth, zenithDirection(snap.date, LA), snap.north),
    mirror: view.mirror,
  };
}

/**
 * Orthographic screen-x of a planet-centric point on the 3D stage.
 * Three.js lookAt puts camera +X on cross(up, toEarth); Mirror then flips X.
 * sceneVector is a rotation, so the EQJ and scene frames share this sign.
 */
function visibleScreenX(point: Vec3, snap: PlanetSnapshot, view: ViewAdjust): number {
  const up = viewCameraUp(view, snap.toEarth, zenithDirection(snap.date, LA), snap.north);
  const front = norm(snap.toEarth);
  const sceneUp = sceneVector(up);
  const sceneFront = sceneVector(front);
  const sceneRight = {
    x: sceneUp.y * sceneFront.z - sceneUp.z * sceneFront.y,
    y: sceneUp.z * sceneFront.x - sceneUp.x * sceneFront.z,
    z: sceneUp.x * sceneFront.y - sceneUp.y * sceneFront.x,
  };
  const scenePoint = sceneVector(point);
  const x = scenePoint.x * sceneRight.x + scenePoint.y * sceneRight.y + scenePoint.z * sceneRight.z;
  return view.mirror ? -x : x;
}

/** Orthographic screen-up of a planet-centric point. Mirror does not flip Y. */
function visibleScreenY(point: Vec3, snap: PlanetSnapshot, view: ViewAdjust): number {
  const up = viewCameraUp(view, snap.toEarth, zenithDirection(snap.date, LA), snap.north);
  const front = norm(snap.toEarth);
  let screenUp = {
    x: up.x - front.x * (up.x * front.x + up.y * front.y + up.z * front.z),
    y: up.y - front.y * (up.x * front.x + up.y * front.y + up.z * front.z),
    z: up.z - front.z * (up.x * front.x + up.y * front.y + up.z * front.z),
  };
  const len = Math.hypot(screenUp.x, screenUp.y, screenUp.z) || 1;
  screenUp = { x: screenUp.x / len, y: screenUp.y / len, z: screenUp.z / len };
  return point.x * screenUp.x + point.y * screenUp.y + point.z * screenUp.z;
}

function jupiterEvent(kind: "rise" | "transit" | "set"): Date {
  if (kind === "transit") return SearchHourAngle(Body.Jupiter, LA, 0, DAY, +1).time.date;
  const dir = kind === "rise" ? +1 : -1;
  const found = SearchRiseSet(Body.Jupiter, LA, dir, DAY, 2)?.date;
  if (!found) throw new Error(`No Jupiter ${kind} from Los Angeles`);
  return found;
}

function saturnEvent(kind: "rise" | "transit"): Date {
  if (kind === "transit") return SearchHourAngle(Body.Saturn, LA, 0, DAY, +1).time.date;
  const found = SearchRiseSet(Body.Saturn, LA, +1, DAY, 2)?.date;
  if (!found) throw new Error("No Saturn rise from Los Angeles");
  return found;
}

function orderBy(values: { name: string; x: number }[]): string[] {
  return values
    .slice()
    .sort((a, b) => a.x - b.x || a.name.localeCompare(b.name))
    .map((row) => row.name);
}

function expectBarMatchesStage(id: PlanetId, when: Date, view: ViewAdjust, previous?: MoonBarAxis | null): void {
  const snap = planetSnapshot(id, when, LA);
  expect(snap.moons.length).toBeGreaterThan(1);
  const layout = moonBarLayout(snap, compassView(snap, view), previous);
  const tilt = moonBarPlaneTiltDeg(snap, compassView(snap, view));
  expect(layout.axis).toBe(moonBarAxisForTilt(tilt, previous));

  if (layout.axis === "vertical") {
    const barOrder = orderBy(layout.moons.map((moon) => ({ name: moon.name, x: moon.screenAu })));
    const stageOrder = orderBy(
      snap.moons.map((moon) => ({ name: moon.name, x: -visibleScreenY(moon.position, snap, view) })),
    );
    expect(barOrder).toEqual(stageOrder);
    for (const moon of snap.moons) {
      const bar = layout.moons.find((row) => row.name === moon.name)!;
      expect(Math.sign(bar.screenAu) || 0).toBe(Math.sign(-visibleScreenY(moon.position, snap, view)) || 0);
    }
    const northY = visibleScreenY(skyAxes(CELESTIAL_NORTH, snap.toEarth).north, snap, view);
    if (Math.abs(northY) > 1e-6) {
      expect(layout.leftLabel).toBe(northY > 0 ? "N" : "S");
      expect(layout.rightLabel).toBe(northY > 0 ? "S" : "N");
    }
  } else {
    const barOrder = orderBy(layout.moons.map((moon) => ({ name: moon.name, x: moon.screenAu })));
    const stageOrder = orderBy(snap.moons.map((moon) => ({ name: moon.name, x: visibleScreenX(moon.position, snap, view) })));
    expect(barOrder).toEqual(stageOrder);
    for (const moon of snap.moons) {
      const bar = layout.moons.find((row) => row.name === moon.name)!;
      expect(Math.sign(bar.screenAu) || 0).toBe(Math.sign(visibleScreenX(moon.position, snap, view)) || 0);
    }
    const east = skyAxes(snap.north, snap.toEarth).east;
    const eastX = visibleScreenX(east, snap, view);
    if (Math.abs(eastX) > 1e-6) {
      expect(layout.leftLabel).toBe(eastX < 0 ? "E" : "W");
      expect(layout.rightLabel).toBe(eastX < 0 ? "W" : "E");
    }
  }
  expect(layout.leftLabel).not.toBe(layout.rightLabel);
}

const SKY: ViewAdjust = { preset: "sky", rollDeg: 0, mirror: false };
const NORTH: ViewAdjust = { preset: "north", rollDeg: 0, mirror: false };

describe("moon-bar axis choice and hysteresis", () => {
  it("uses 45° on the first look, then 50° / 40° so the strip does not flicker", () => {
    expect(moonBarAxisForTilt(45)).toBe("horizontal");
    expect(moonBarAxisForTilt(45.01)).toBe("vertical");
    expect(moonBarAxisForTilt(44.9, "horizontal")).toBe("horizontal");
    expect(moonBarAxisForTilt(49.9, "horizontal")).toBe("horizontal");
    expect(moonBarAxisForTilt(50, "horizontal")).toBe("vertical");
    expect(moonBarAxisForTilt(49.9, "vertical")).toBe("vertical");
    expect(moonBarAxisForTilt(40.1, "vertical")).toBe("vertical");
    expect(moonBarAxisForTilt(40, "vertical")).toBe("horizontal");
    expect(moonBarAxisForTilt(44, "vertical")).toBe("vertical");
    expect(moonBarAxisForTilt(44, "horizontal")).toBe("horizontal");
  });

  it("keeps the previous axis while Saturn's Sky tilt sits inside the hysteresis band", () => {
    const when = new Date("2026-12-30T05:00:00Z");
    const snap = planetSnapshot("saturn", when, LA);
    const view = compassView(snap, SKY);
    const tilt = moonBarPlaneTiltDeg(snap, view);
    expect(tilt).toBeGreaterThan(40);
    expect(tilt).toBeLessThan(50);
    expect(moonBarLayout(snap, view).axis).toBe("horizontal");
    expect(moonBarLayout(snap, view, "horizontal").axis).toBe("horizontal");
    expect(moonBarLayout(snap, view, "vertical").axis).toBe("vertical");
  });
});

describe("moon indicator follows the visible View orientation", () => {
  const rise = new Date(jupiterEvent("rise").getTime() + 50 * 60 * 1000);
  const transit = jupiterEvent("transit");
  const saturnRise = new Date(saturnEvent("rise").getTime() + 50 * 60 * 1000);
  const saturnTransit = saturnEvent("transit");

  it("matches the 3D order in the default Sky view from Los Angeles", () => {
    expectBarMatchesStage("jupiter", rise, SKY);
    expectBarMatchesStage("jupiter", transit, SKY);
    expectBarMatchesStage("saturn", saturnRise, SKY);
    expectBarMatchesStage("saturn", saturnTransit, SKY);
    expectBarMatchesStage("mars", rise, SKY);
  });

  it("uses E/W when the moon plane is near screen-horizontal and N/S when it is near-vertical", () => {
    const jTransit = planetSnapshot("jupiter", transit, LA);
    const jRise = planetSnapshot("jupiter", rise, LA);
    const sTransit = planetSnapshot("saturn", saturnTransit, LA);
    const sRise = planetSnapshot("saturn", saturnRise, LA);

    expect(moonBarPlaneTiltDeg(jTransit, compassView(jTransit, SKY))).toBeLessThan(45);
    expect(moonBarLayout(jTransit, compassView(jTransit, SKY)).axis).toBe("horizontal");
    expect(["E", "W"]).toContain(moonBarLayout(jTransit, compassView(jTransit, SKY)).leftLabel);

    expect(moonBarPlaneTiltDeg(sTransit, compassView(sTransit, NORTH))).toBeLessThan(45);
    expect(moonBarLayout(sTransit, compassView(sTransit, NORTH)).leftLabel).toMatch(/^[EW]$/);

    expect(moonBarPlaneTiltDeg(jRise, compassView(jRise, SKY))).toBeGreaterThan(45);
    const riseLayout = moonBarLayout(jRise, compassView(jRise, SKY));
    expect(riseLayout.axis).toBe("vertical");
    expect(["N", "S"]).toContain(riseLayout.leftLabel);
    expect(["N", "S"]).toContain(riseLayout.rightLabel);

    expect(moonBarPlaneTiltDeg(sRise, compassView(sRise, SKY))).toBeGreaterThan(45);
    expect(moonBarLayout(sRise, compassView(sRise, SKY)).axis).toBe("vertical");
  });

  it("spreads near-vertical Saturn moons along the strip instead of collapsing them", () => {
    const snap = planetSnapshot("saturn", saturnTransit, LA);
    const upright = compassView(snap, { ...NORTH, rollDeg: 90 });
    expect(moonBarPlaneTiltDeg(snap, upright)).toBeGreaterThan(50);
    const layout = moonBarLayout(snap, upright);
    expect(layout.axis).toBe("vertical");
    const verticalSpread = Math.max(...layout.moons.map((m) => m.screenAu)) - Math.min(...layout.moons.map((m) => m.screenAu));
    const screenX = snap.moons.map((moon) => visibleScreenX(moon.position, snap, { ...NORTH, rollDeg: 90 }));
    const horizontalSpread = Math.max(...screenX) - Math.min(...screenX);
    expect(verticalSpread).toBeGreaterThan(horizontalSpread * 2);
    expectBarMatchesStage("saturn", saturnTransit, { ...NORTH, rollDeg: 90 });
  });

  it("flips moons and swaps E/W when Mirror is on in horizontal mode", () => {
    const snap = planetSnapshot("jupiter", transit, LA);
    const plain = moonBarLayout(snap, compassView(snap, SKY));
    const mirrored = moonBarLayout(snap, compassView(snap, { ...SKY, mirror: true }));
    expect(plain.axis).toBe("horizontal");
    expect(mirrored.axis).toBe("horizontal");
    expect(mirrored.leftLabel).toBe(plain.rightLabel);
    expect(mirrored.rightLabel).toBe(plain.leftLabel);
    for (const moon of plain.moons) {
      const flipped = mirrored.moons.find((row) => row.name === moon.name)!;
      expect(flipped.screenAu).toBeCloseTo(-moon.screenAu, 10);
    }
    expectBarMatchesStage("jupiter", transit, { ...SKY, mirror: true });
    expectBarMatchesStage("saturn", saturnTransit, { ...NORTH, mirror: true });
  });

  it("keeps N/S labels and top-to-bottom order when Mirror is on in vertical mode", () => {
    const snap = planetSnapshot("saturn", saturnTransit, LA);
    const view = { ...NORTH, rollDeg: 90 };
    const plain = moonBarLayout(snap, compassView(snap, view));
    const mirrored = moonBarLayout(snap, compassView(snap, { ...view, mirror: true }));
    expect(plain.axis).toBe("vertical");
    expect(mirrored.axis).toBe("vertical");
    expect(mirrored.leftLabel).toBe(plain.leftLabel);
    expect(mirrored.rightLabel).toBe(plain.rightLabel);
    for (const moon of plain.moons) {
      const same = mirrored.moons.find((row) => row.name === moon.name)!;
      expect(same.screenAu).toBeCloseTo(moon.screenAu, 10);
    }
    expectBarMatchesStage("saturn", saturnTransit, { ...view, mirror: true });
  });

  it("flips moons and swaps E/W after the 180° tap in horizontal mode", () => {
    const snap = planetSnapshot("jupiter", transit, LA);
    const plain = moonBarLayout(snap, compassView(snap, SKY));
    const flipped = moonBarLayout(snap, compassView(snap, { ...SKY, rollDeg: 180 }));
    expect(plain.axis).toBe("horizontal");
    expect(flipped.axis).toBe("horizontal");
    expect(flipped.leftLabel).toBe(plain.rightLabel);
    expect(flipped.rightLabel).toBe(plain.leftLabel);
    expectBarMatchesStage("jupiter", transit, { ...SKY, rollDeg: 180 });
    expectBarMatchesStage("jupiter", transit, { ...SKY, rollDeg: -180 });
    expectBarMatchesStage("saturn", saturnTransit, { ...NORTH, rollDeg: 180 });
  });

  it("swaps N/S after the 180° tap in vertical mode", () => {
    const snap = planetSnapshot("jupiter", rise, LA);
    const plain = moonBarLayout(snap, compassView(snap, SKY));
    const flipped = moonBarLayout(snap, compassView(snap, { ...SKY, rollDeg: 180 }));
    expect(plain.axis).toBe("vertical");
    expect(flipped.axis).toBe("vertical");
    expect(flipped.leftLabel).toBe(plain.rightLabel);
    expect(flipped.rightLabel).toBe(plain.leftLabel);
    expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg: 180 });
    expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg: -180 });
    expectBarMatchesStage("saturn", saturnRise, { ...SKY, rollDeg: 180 });
  });

  it("keeps order and end labels aligned after Roll past ±90°", () => {
    for (const rollDeg of [91, 120, -91, -135]) {
      expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg, mirror: false });
      expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg, mirror: true });
      expectBarMatchesStage("jupiter", transit, { ...SKY, rollDeg, mirror: false });
      expectBarMatchesStage("saturn", saturnRise, { ...NORTH, rollDeg, mirror: false });
      expectBarMatchesStage("saturn", saturnTransit, { ...NORTH, rollDeg, mirror: true });
    }
  });

  it("matches Sky and Celestial North Up, including parallactic roll", () => {
    expectBarMatchesStage("jupiter", rise, SKY);
    expectBarMatchesStage("jupiter", rise, NORTH);
    expectBarMatchesStage("jupiter", transit, SKY);
    expectBarMatchesStage("jupiter", transit, NORTH);

    const snap = planetSnapshot("jupiter", transit, LA);
    const sky = moonBarLayout(snap, compassView(snap, SKY));
    const north = moonBarLayout(snap, compassView(snap, NORTH));
    expect(sky.axis).toBe("horizontal");
    expect(north.axis).toBe("horizontal");
    const skyEastX = visibleScreenX(skyAxes(snap.north, snap.toEarth).east, snap, SKY);
    const northEastX = visibleScreenX(skyAxes(snap.north, snap.toEarth).east, snap, NORTH);
    expect(sky.leftLabel).toBe(skyEastX < 0 ? "E" : "W");
    expect(north.leftLabel).toBe(northEastX < 0 ? "E" : "W");
    const skyOrder = orderBy(sky.moons.map((moon) => ({ name: moon.name, x: moon.screenAu })));
    const northOrder = orderBy(north.moons.map((moon) => ({ name: moon.name, x: moon.screenAu })));
    if (Math.sign(skyEastX) !== Math.sign(northEastX)) {
      expect(sky.leftLabel).not.toBe(north.leftLabel);
      expect(skyOrder).toEqual(northOrder.slice().reverse());
    }
  });

  it("puts east on the left for unmirrored Celestial North Up when the pole is near north", () => {
    const snap = planetSnapshot("jupiter", transit, LA);
    const layout = moonBarLayout(snap, compassView(snap, NORTH));
    const eastX = visibleScreenX(skyAxes(snap.north, snap.toEarth).east, snap, NORTH);
    expect(layout.axis).toBe("horizontal");
    expect(eastX).toBeLessThan(0);
    expect(layout.leftLabel).toBe("E");
    expect(layout.rightLabel).toBe("W");
  });

  it("leaves the Earth Easter egg without a moon strip", () => {
    const earth = earthSnapshot(new Date("2026-12-30T20:00:00Z"), LA, DEFAULT_LOCATION);
    expect(earth.moons).toEqual([]);
  });
});
