import { Body, EclipticLongitude, Equator, Horizon, SearchHourAngle } from "astronomy-engine";
import { describe, expect, it } from "vitest";
import {
  diagramOrbitRadii,
  ellipsePoint,
  ellipseRadiusAu,
  observerLimbCanvasAngle,
  observerLimbLocal,
  orbitDiagramLayout,
  planetAboveHorizonCone,
  planetOrbitShape,
  solarHourAngleHours,
} from "../src/diagrams";
import { DEFAULT_LOCATION, makeObserver, planetSnapshot } from "../src/ephemeris";

const LA = makeObserver(DEFAULT_LOCATION);
const CANVAS = { w: 360, h: 228 };

function snapshotAt(id: "jupiter" | "mercury" | "mars", date: Date) {
  return planetSnapshot(id, date, LA, { events: false, night: false });
}

function hourAngleDate(hourAngle: number, start: Date): Date {
  return SearchHourAngle(Body.Sun, LA, hourAngle, start).time.date;
}

function altitude(body: Body, date: Date): number {
  const eq = Equator(body, date, LA, true, true);
  return Horizon(date, LA, eq.ra, eq.dec, "normal").altitude;
}

function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

describe("orbit diagram scale", () => {
  it("parks Earth at half an outer planet's orbit and keeps the planet's radius", () => {
    for (const planetAu of [1.52, 5.1, 9.5, 19.2, 30.1]) {
      const radii = diagramOrbitRadii("outer", 1, planetAu);
      expect(radii.planet).toBeCloseTo(planetAu);
      expect(radii.earth / radii.planet).toBeCloseTo(0.5, 5);
    }
  });

  it("keeps Mercury and Venus inside Earth's true orbit", () => {
    const mercury = diagramOrbitRadii("inner", 1, 0.39);
    const venus = diagramOrbitRadii("inner", 1.01, 0.72);
    expect(mercury).toEqual({ earth: 1, planet: 0.39 });
    expect(venus.earth).toBeGreaterThan(venus.planet);
  });
});

describe("observer horizon angle", () => {
  const start = new Date("2026-12-28T00:00:00Z");

  it("places noon, sunset, midnight, and sunrise on the correct limbs", () => {
    const noon = observerLimbLocal(0, 10);
    const sunset = observerLimbLocal(6, 10);
    const midnight = observerLimbLocal(12, 10);
    const sunrise = observerLimbLocal(18, 10);
    expect(noon.x).toBeCloseTo(10, 6);
    expect(noon.y).toBeCloseTo(0, 6);
    expect(sunset.x).toBeCloseTo(0, 6);
    expect(sunset.y).toBeCloseTo(-10, 6);
    expect(midnight.x).toBeCloseTo(-10, 6);
    expect(midnight.y).toBeCloseTo(0, 6);
    expect(sunrise.x).toBeCloseTo(0, 6);
    expect(sunrise.y).toBeCloseTo(10, 6);
    expect(observerLimbCanvasAngle(6)).toBeCloseTo(-Math.PI / 2, 6);

    const noonLayout = orbitDiagramLayout(snapshotAt("jupiter", hourAngleDate(0, start)), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    const sunsetLayout = orbitDiagramLayout(snapshotAt("jupiter", hourAngleDate(6, start)), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    const midnightLayout = orbitDiagramLayout(snapshotAt("jupiter", hourAngleDate(12, start)), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    const sunriseLayout = orbitDiagramLayout(snapshotAt("jupiter", hourAngleDate(18, start)), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    // Late December: Earth is near 12 o'clock, Sun below it. Canvas y grows downward.
    expect(noonLayout.observer.y).toBeGreaterThan(noonLayout.earth.y);
    expect(sunsetLayout.observer.x).toBeGreaterThan(sunsetLayout.earth.x);
    expect(midnightLayout.observer.y).toBeLessThan(midnightLayout.earth.y);
    expect(sunriseLayout.observer.x).toBeLessThan(sunriseLayout.earth.x);
  });

  it("puts 9:25 PM solar time on the evening limb, upper-right when Earth is near 12 o'clock", () => {
    const evening = hourAngleDate(9 + 25 / 60, start);
    const snap = snapshotAt("jupiter", evening);
    const layout = orbitDiagramLayout(snap, DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    expect(solarHourAngleHours(evening, DEFAULT_LOCATION)).toBeCloseTo(9 + 25 / 60, 3);
    const earthLon = EclipticLongitude(Body.Earth, evening);
    expect(earthLon).toBeGreaterThan(80);
    expect(earthLon).toBeLessThan(110);
    expect(layout.observer.x).toBeGreaterThan(layout.earth.x);
    expect(layout.observer.y).toBeLessThan(layout.earth.y);
    const noon = orbitDiagramLayout(snapshotAt("jupiter", hourAngleDate(0, start)), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    const sunDx = noon.cx - noon.earth.x;
    const sunDy = noon.cy - noon.earth.y;
    const obsDx = noon.observer.x - noon.earth.x;
    const obsDy = noon.observer.y - noon.earth.y;
    expect(obsDx * sunDx + obsDy * sunDy).toBeGreaterThan(0);
  });

  it("matches Los Angeles Jupiter altitude against the 180° horizon cone", () => {
    const midnight = hourAngleDate(12, start);
    const noon = hourAngleDate(0, start);
    const evening = new Date("2026-12-29T02:26:00Z");
    const midnightLayout = orbitDiagramLayout(snapshotAt("jupiter", midnight), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    const noonLayout = orbitDiagramLayout(snapshotAt("jupiter", noon), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
    const eveningLayout = orbitDiagramLayout(snapshotAt("jupiter", evening), DEFAULT_LOCATION, CANVAS.w, CANVAS.h);

    expect(altitude(Body.Jupiter, midnight)).toBeGreaterThan(20);
    expect(planetAboveHorizonCone(midnightLayout)).toBe(true);

    expect(altitude(Body.Jupiter, noon)).toBeLessThan(-10);
    expect(planetAboveHorizonCone(noonLayout)).toBe(false);

    expect(altitude(Body.Jupiter, evening)).toBeLessThan(0);
    expect(planetAboveHorizonCone(eveningLayout)).toBe(false);
    expect(eveningLayout.observer.x).toBeGreaterThan(eveningLayout.earth.x);
  });
});

describe("elliptical orbit geometry", () => {
  const when = new Date("2026-12-29T02:26:00Z");

  it("uses real eccentricities with the Sun at the focus", () => {
    const mercury = planetOrbitShape(Body.Mercury, when);
    const mars = planetOrbitShape(Body.Mars, when);
    const earth = planetOrbitShape(Body.Earth, when);
    expect(mercury.e).toBeGreaterThan(0.2);
    expect(mercury.e).toBeLessThan(0.21);
    expect(mars.e).toBeGreaterThan(0.09);
    expect(mars.e).toBeLessThan(0.1);
    expect(earth.e).toBeGreaterThan(0.016);
    expect(earth.e).toBeLessThan(0.017);

    for (const shape of [mercury, mars, earth]) {
      const peri = ellipsePoint(shape, shape.perihelionLonRad);
      const apo = ellipsePoint(shape, shape.perihelionLonRad + Math.PI);
      expect(Math.hypot(peri.x, peri.y)).toBeCloseTo(shape.perihelionAu, 5);
      expect(Math.hypot(apo.x, apo.y)).toBeCloseTo(shape.aphelionAu, 5);
      expect(Math.hypot(peri.x, peri.y)).toBeCloseTo(shape.a * (1 - shape.e), 5);
      expect(Math.hypot(apo.x, apo.y)).toBeCloseTo(shape.a * (1 + shape.e), 5);
      const focusSep = 2 * shape.a * shape.e;
      const emptyFocus = {
        x: -Math.cos(shape.perihelionLonRad) * focusSep,
        y: -Math.sin(shape.perihelionLonRad) * focusSep,
      };
      for (let i = 0; i < 12; i++) {
        const p = ellipsePoint(shape, (i / 12) * Math.PI * 2);
        const toSun = Math.hypot(p.x, p.y);
        const toEmpty = Math.hypot(p.x - emptyFocus.x, p.y - emptyFocus.y);
        expect(toSun + toEmpty).toBeCloseTo(2 * shape.a, 5);
      }
    }
  });

  it("keeps live Earth and planet markers on their scaled ellipses", () => {
    for (const id of ["mercury", "mars", "jupiter"] as const) {
      const snap = snapshotAt(id, when);
      const layout = orbitDiagramLayout(snap, DEFAULT_LOCATION, CANVAS.w, CANVAS.h);
      const radii = diagramOrbitRadii(id === "mercury" ? "inner" : "outer", layout.earthShape.a, layout.planetShape.a);
      const earthR = ellipseRadiusAu({ ...layout.earthShape, a: radii.earth }, layout.earthLonRad);
      const planetR = ellipseRadiusAu({ ...layout.planetShape, a: radii.planet }, layout.planetLonRad);
      const earthScreenR = Math.hypot(layout.earth.x - layout.cx, layout.earth.y - layout.cy) / layout.scale;
      const planetScreenR = Math.hypot(layout.planet.x - layout.cx, layout.planet.y - layout.cy) / layout.scale;
      expect(earthScreenR).toBeCloseTo(earthR, 6);
      expect(planetScreenR).toBeCloseTo(planetR, 6);
      expect(Math.abs(angDiff(Math.atan2(layout.cy - layout.earth.y, layout.earth.x - layout.cx), layout.earthLonRad))).toBeLessThan(1e-6);
      expect(Math.abs(angDiff(Math.atan2(layout.cy - layout.planet.y, layout.planet.x - layout.cx), layout.planetLonRad))).toBeLessThan(1e-6);

      const peri = ellipsePoint(layout.planetShape, layout.planetShape.perihelionLonRad, radii.planet);
      const apo = ellipsePoint(layout.planetShape, layout.planetShape.perihelionLonRad + Math.PI, radii.planet);
      expect(Math.hypot(peri.x, peri.y)).toBeLessThan(Math.hypot(apo.x, apo.y));
    }
  });

  it("shows Mercury's orbit as visibly off-center", () => {
    const mercury = planetOrbitShape(Body.Mercury, when);
    const peri = ellipsePoint(mercury, mercury.perihelionLonRad);
    const apo = ellipsePoint(mercury, mercury.perihelionLonRad + Math.PI);
    const offset = Math.hypot((peri.x + apo.x) / 2, (peri.y + apo.y) / 2);
    expect(offset / mercury.a).toBeCloseTo(mercury.e, 5);
    expect(offset).toBeGreaterThan(0.07);
  });
});
