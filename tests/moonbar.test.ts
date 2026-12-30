import { describe, expect, it } from "vitest";
import { Body, SearchHourAngle, SearchRiseSet } from "astronomy-engine";
import { moonBarLayout, type CompassView } from "../src/diagrams";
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

function jupiterEvent(kind: "rise" | "transit" | "set"): Date {
  if (kind === "transit") return SearchHourAngle(Body.Jupiter, LA, 0, DAY, +1).time.date;
  const dir = kind === "rise" ? +1 : -1;
  const found = SearchRiseSet(Body.Jupiter, LA, dir, DAY, 2)?.date;
  if (!found) throw new Error(`No Jupiter ${kind} from Los Angeles`);
  return found;
}

function orderBy(values: { name: string; x: number }[]): string[] {
  return values
    .slice()
    .sort((a, b) => a.x - b.x || a.name.localeCompare(b.name))
    .map((row) => row.name);
}

function expectBarMatchesStage(id: PlanetId, when: Date, view: ViewAdjust): void {
  const snap = planetSnapshot(id, when, LA);
  expect(snap.moons.length).toBeGreaterThan(1);
  const layout = moonBarLayout(snap, compassView(snap, view));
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
  expect(layout.leftLabel).not.toBe(layout.rightLabel);
}

const SKY: ViewAdjust = { preset: "sky", rollDeg: 0, mirror: false };
const NORTH: ViewAdjust = { preset: "north", rollDeg: 0, mirror: false };

describe("moon indicator follows the visible View orientation", () => {
  const rise = new Date(jupiterEvent("rise").getTime() + 50 * 60 * 1000);
  const transit = jupiterEvent("transit");

  it("matches the 3D left-to-right order in the default Sky view from Los Angeles", () => {
    expectBarMatchesStage("jupiter", rise, SKY);
    expectBarMatchesStage("jupiter", transit, SKY);
    expectBarMatchesStage("saturn", rise, SKY);
    expectBarMatchesStage("mars", rise, SKY);
  });

  it("flips moons and swaps E/W when Mirror is on", () => {
    const snap = planetSnapshot("jupiter", rise, LA);
    const plain = moonBarLayout(snap, compassView(snap, SKY));
    const mirrored = moonBarLayout(snap, compassView(snap, { ...SKY, mirror: true }));
    expect(mirrored.leftLabel).toBe(plain.rightLabel);
    expect(mirrored.rightLabel).toBe(plain.leftLabel);
    for (const moon of plain.moons) {
      const flipped = mirrored.moons.find((row) => row.name === moon.name)!;
      expect(flipped.screenAu).toBeCloseTo(-moon.screenAu, 10);
    }
    expectBarMatchesStage("jupiter", rise, { ...SKY, mirror: true });
    expectBarMatchesStage("saturn", rise, { ...SKY, mirror: true });
  });

  it("flips moons and swaps E/W after the 180° tap", () => {
    const snap = planetSnapshot("jupiter", rise, LA);
    const plain = moonBarLayout(snap, compassView(snap, SKY));
    const flipped = moonBarLayout(snap, compassView(snap, { ...SKY, rollDeg: 180 }));
    expect(flipped.leftLabel).toBe(plain.rightLabel);
    expect(flipped.rightLabel).toBe(plain.leftLabel);
    expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg: 180 });
    expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg: -180 });
    expectBarMatchesStage("saturn", transit, { ...NORTH, rollDeg: 180 });
  });

  it("keeps order and E/W aligned after Roll past ±90°", () => {
    for (const rollDeg of [91, 120, -91, -135]) {
      expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg, mirror: false });
      expectBarMatchesStage("jupiter", rise, { ...SKY, rollDeg, mirror: true });
      expectBarMatchesStage("saturn", rise, { ...NORTH, rollDeg, mirror: false });
    }
  });

  it("matches Sky and Celestial North Up, including parallactic roll", () => {
    expectBarMatchesStage("jupiter", rise, SKY);
    expectBarMatchesStage("jupiter", rise, NORTH);
    expectBarMatchesStage("jupiter", transit, SKY);
    expectBarMatchesStage("jupiter", transit, NORTH);

    const snap = planetSnapshot("jupiter", rise, LA);
    const sky = moonBarLayout(snap, compassView(snap, SKY));
    const north = moonBarLayout(snap, compassView(snap, NORTH));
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
    expect(eastX).toBeLessThan(0);
    expect(layout.leftLabel).toBe("E");
    expect(layout.rightLabel).toBe("W");
  });
});
