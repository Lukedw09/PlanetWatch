import { describe, expect, it } from "vitest";
import { Body, GeoVector, HelioVector, RotationAxis } from "astronomy-engine";
import { Quaternion, Vector3 } from "three";
import { galileanMoons, marsMoons, saturnMoons, scale, vFrom, type Vec3 } from "../src/ephemeris";
import { sceneVector, tidalLockQuaternion } from "../src/moons";

function turnDeg(a: Quaternion, b: Quaternion): number {
  const dot = Math.min(1, Math.abs(a.dot(b)));
  return (2 * Math.acos(dot) * 180) / Math.PI;
}

function expectLocked(position: Vector3, pole: Vector3, q: Quaternion): void {
  const near = new Vector3(1, 0, 0).applyQuaternion(q);
  const spin = new Vector3(0, 1, 0).applyQuaternion(q);
  expect(near.dot(position.clone().normalize())).toBeLessThan(-0.98);
  expect(spin.dot(pole.clone().normalize())).toBeGreaterThan(0.95);
}

/** Largest turn between adjacent samples. A flip is ~180°; orbital steps here are a few degrees. */
function maxTurn(samples: { position: Vector3; pole: Vector3 }[]): number {
  const q = new Quaternion();
  let prev: Quaternion | null = null;
  let worst = 0;
  for (const sample of samples) {
    tidalLockQuaternion(sample.position, sample.pole, q);
    expectLocked(sample.position, sample.pole, q);
    if (prev) worst = Math.max(worst, turnDeg(prev, q));
    prev = q.clone();
  }
  return worst;
}

function circle(pole: Vector3, steps: number): { position: Vector3; pole: Vector3 }[] {
  const axis = pole.clone().normalize();
  const helper = Math.abs(axis.x) < 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const node = new Vector3().crossVectors(helper, axis).normalize();
  const tangent = new Vector3().crossVectors(axis, node).normalize();
  const out: { position: Vector3; pole: Vector3 }[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    out.push({
      position: node.clone().multiplyScalar(Math.cos(a)).addScaledVector(tangent, Math.sin(a)),
      pole: axis,
    });
  }
  return out;
}

describe("tidal lock", () => {
  it("keeps a continuous spin axis through a full equatorial orbit, including the −X axis", () => {
    const samples = circle(new Vector3(0, 1, 0), 360);
    const crossed = samples.some((s) => s.position.x < -0.99 && Math.hypot(s.position.y, s.position.z) < 0.15);
    expect(crossed).toBe(true);
    expect(maxTurn(samples)).toBeLessThan(5);
  });

  it("stays continuous for a tilted pole", () => {
    expect(maxTurn(circle(new Vector3(0.35, 0.7, 0.62), 360))).toBeLessThan(5);
  });

  it("does not reverse where the shortest-arc rotation flips", () => {
    const from = new Vector3(1, 0, 0);
    let prevOld: Quaternion | null = null;
    let prevNew: Quaternion | null = null;
    let worstOld = 0;
    let worstNew = 0;
    const steps = 48 * 12;
    for (let i = 0; i <= steps; i++) {
      const date = new Date(START.getTime() + i * 5 * 60_000);
      const north = vFrom(RotationAxis(Body.Jupiter, date).north);
      const toEarth = scale(vFrom(GeoVector(Body.Jupiter, date, true)), -1);
      const toSun = scale(vFrom(HelioVector(Body.Jupiter, date)), -1);
      const io = galileanMoons(date, north, toEarth, toSun).find((moon) => moon.name === "Io");
      const pos = sceneVector(io!.position).normalize();
      const pole = sceneVector(north);
      const nextNew = tidalLockQuaternion(pos, pole);
      const nextOld = new Quaternion().setFromUnitVectors(from, pos);
      if (prevNew && prevOld) {
        worstNew = Math.max(worstNew, turnDeg(prevNew, nextNew));
        worstOld = Math.max(worstOld, turnDeg(prevOld, nextOld));
      }
      prevNew = nextNew;
      prevOld = nextOld;
    }
    expect(worstOld).toBeGreaterThan(90);
    expect(worstNew).toBeLessThan(5);
  });
});

const START = new Date("2026-12-21T20:00:00Z");

function sampleMoons(
  stepMin: number,
  minutes: number,
  read: (date: Date, north: Vec3, toEarth: Vec3) => { name: string; position: Vec3 }[],
  body: Body,
): Record<string, { position: Vector3; pole: Vector3 }[]> {
  const series: Record<string, { position: Vector3; pole: Vector3 }[]> = {};
  const steps = Math.round(minutes / stepMin);
  for (let i = 0; i <= steps; i++) {
    const date = new Date(START.getTime() + i * stepMin * 60_000);
    const north = vFrom(RotationAxis(body, date).north);
    const toEarth = scale(vFrom(GeoVector(body, date, true)), -1);
    const pole = sceneVector(north);
    for (const moon of read(date, north, toEarth)) {
      (series[moon.name] ??= []).push({ position: sceneVector(moon.position), pole });
    }
  }
  return series;
}

describe("moon orientation over a full orbit", () => {
  it("has no sudden flip for Io, Europa, Ganymede, or Callisto", () => {
    const series = sampleMoons(
      30,
      17 * 24 * 60,
      (date, north, toEarth) => {
        const toSun = scale(vFrom(HelioVector(Body.Jupiter, date)), -1);
        return galileanMoons(date, north, toEarth, toSun);
      },
      Body.Jupiter,
    );
    for (const name of ["Io", "Europa", "Ganymede", "Callisto"]) {
      const samples = series[name];
      expect(samples!.length).toBeGreaterThan(40);
      expect(maxTurn(samples!), `${name} flipped`).toBeLessThan(45);
    }
  });

  it("has no sudden flip for Phobos, Deimos, Titan, Rhea, Dione, or Tethys", () => {
    const mars = sampleMoons(5, 32 * 60, (date, north, toEarth) => marsMoons(date, north, toEarth), Body.Mars);
    const saturn = sampleMoons(60, 17 * 24 * 60, (date, north, toEarth) => saturnMoons(date, north, toEarth), Body.Saturn);
    for (const [name, samples] of Object.entries({ ...mars, ...saturn })) {
      expect(maxTurn(samples), `${name} flipped`).toBeLessThan(45);
    }
  });
});
