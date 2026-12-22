import { describe, expect, it } from "vitest";
import { leftColumnLayout } from "../src/layout";
import { saturnIconGeometry } from "../src/icons";
import {
  SATURN_RING_RATIO,
  compassMetrics,
  diskOverlay,
  poleScreen,
  saturnCenter,
  saturnRingExtents,
} from "../src/diagrams";
import { boxesOverlap } from "../src/layout";

describe("MoonWatch compass geometry", () => {
  it("gives every planet, including Saturn, the same full globe inside the bezel", () => {
    const m = compassMetrics(120);
    expect(m.globe).toBeGreaterThan(85);
    expect(m.globe).toBeLessThan(m.bezelInner);
    expect(m.bezelInner).toBeLessThan(m.bezelOuter);
    expect(m.bezelOuter).toBeLessThan(120);
    expect(m.poleOuter).toBeGreaterThan(m.bezelOuter);
    expect(m.poleOuter).toBeLessThanOrEqual(117);
    expect(SATURN_RING_RATIO).toBeGreaterThan(2.1);
    expect(SATURN_RING_RATIO).toBeLessThan(2.4);
  });

  it("bows the equator away from the near pole and parks a full-phase sub-solar point on the disk", () => {
    const north = { x: 0, y: 0, z: 1 };
    const tilt = (30 * Math.PI) / 180;
    const toEarth = { x: Math.cos(tilt), y: 0, z: Math.sin(tilt) };
    const overlay = diskOverlay(north, toEarth, toEarth);
    expect(overlay.pole.y).toBeLessThan(-0.9);
    expect(Math.abs(overlay.pole.x)).toBeLessThan(0.05);
    const bow = overlay.equator
      .filter((p) => p.front > 0.2 && Math.abs(p.x) < 0.08)
      .sort((a, b) => Math.abs(a.x) - Math.abs(b.x))[0];
    expect(bow).toBeTruthy();
    expect(bow!.y).toBeGreaterThan(0.35);
    expect(overlay.subSolar.front).toBeGreaterThan(0.95);
    expect(Math.hypot(overlay.subSolar.x, overlay.subSolar.y)).toBeLessThan(0.08);
  });

  it("puts a limb sub-solar point on the screen edge when the Sun is due celestial north", () => {
    const north = { x: 0, y: 0, z: 1 };
    const toEarth = { x: 1, y: 0, z: 0 };
    const toSun = { x: 0, y: 0, z: 1 };
    const sun = diskOverlay(north, toEarth, toSun).subSolar;
    expect(sun.front).toBeCloseTo(0, 5);
    expect(sun.y).toBeLessThan(-0.9);
    expect(poleScreen(0).y).toBeCloseTo(-1, 5);
  });

  it("keeps Saturn's ring tips inside the desktop viewport without shrinking the globe", () => {
    for (const [vw, vh] of [
      [1280, 800],
      [1440, 900],
    ] as const) {
      const layout = leftColumnLayout(vw, vh, { hasEvent: true, hasMoons: true });
      const above = Math.max(layout.moons.y + layout.moons.h, layout.event.y + layout.event.h, layout.distance.y + layout.distance.h) + 4;
      const placed = saturnCenter(
        layout.dial,
        { left: 8, top: above, right: layout.controls.x - 8, bottom: vh - 8 },
        -6.2,
        (3.5 * Math.PI) / 180,
      );
      expect(placed.box.w).toBe(240);
      expect(placed.box.h).toBe(240);
      const globe = compassMetrics(120).globe;
      expect(placed.rx).toBeGreaterThan(compassMetrics(120).bezelOuter + 20);
      expect(placed.rx).toBeGreaterThan(globe * 1.6);
      const ext = saturnRingExtents(placed.rx, -6.2, (3.5 * Math.PI) / 180);
      const cx = placed.box.x + placed.box.w / 2;
      const cy = placed.box.y + placed.box.h / 2;
      expect(cx - ext.hx).toBeGreaterThanOrEqual(7);
      expect(cx + ext.hx).toBeLessThanOrEqual(layout.controls.x - 7);
      expect(cy - ext.hy).toBeGreaterThanOrEqual(above - 1);
      expect(cy + ext.hy).toBeLessThanOrEqual(vh - 7);
      for (const box of [layout.orbit, layout.distance, layout.event, layout.moons, layout.controls, layout.readout]) {
        expect(boxesOverlap(placed.box, box)).toBe(false);
      }
    }
  });
});

describe("Saturn distance icon", () => {
  it("centers a globe on the icon and keeps the ring ellipse inside the canvas", () => {
    const geo = saturnIconGeometry(72, -6.2);
    expect(geo.globe).toBeGreaterThan(12);
    expect(geo.rx).toBeGreaterThan(geo.globe * 1.8);
    expect(geo.rx).toBeLessThan(36);
    expect(geo.ry).toBeGreaterThan(1);
    expect(geo.ry).toBeLessThan(geo.rx * 0.25);
    const edgeOn = saturnIconGeometry(72, 0.2);
    expect(edgeOn.ry).toBeGreaterThan(1);
    expect(edgeOn.ry).toBeLessThan(geo.ry + 0.01);
  });
});
