import { describe, expect, it } from "vitest";
import { Vector3 } from "three";
import { DEIMOS_SPEC, PHOBOS_SPEC, buildPotato, moonGeometry, semiAxes, shapeRelief } from "../src/moons";

describe("Phobos and Deimos shapes", () => {
  it("builds Phobos as a 27×22×18 potato, not a sphere", () => {
    const axes = semiAxes(PHOBOS_SPEC.axes);
    expect(axes[0] / axes[1]).toBeCloseTo(27 / 22, 2);
    expect(axes[0] / axes[2]).toBeCloseTo(27 / 18, 2);
    const geo = buildPotato(PHOBOS_SPEC);
    geo.computeBoundingBox();
    const size = geo.boundingBox!.getSize(new Vector3());
    const sorted = [size.x, size.y, size.z].sort((a, b) => b - a);
    expect(sorted[0]! / sorted[2]!).toBeGreaterThan(1.25);
    expect(sorted[0]! / sorted[1]!).toBeGreaterThan(1.08);
    geo.dispose();
  });

  it("builds a smoother, less elongated Deimos", () => {
    const phobos = shapeRelief(PHOBOS_SPEC);
    const deimos = shapeRelief(DEIMOS_SPEC);
    expect(phobos.relief).toBeGreaterThan(deimos.relief);
    expect(deimos.relief).toBeGreaterThan(0.005);
    const ratio = (axes: [number, number, number]) => {
      const [a, b, c] = semiAxes(axes);
      return Math.max(a, b, c) / Math.min(a, b, c);
    };
    expect(ratio(DEIMOS_SPEC.axes)).toBeLessThan(ratio(PHOBOS_SPEC.axes));
    expect(ratio(DEIMOS_SPEC.axes)).toBeCloseTo(15 / 10.4, 1);
  });

  it("puts a deep Stickney-like hollow on Phobos's long axis", () => {
    const geo = buildPotato({ ...PHOBOS_SPEC, roughness: 0, craters: PHOBOS_SPEC.craters.slice(0, 1) });
    const pos = geo.getAttribute("position");
    let near = Infinity;
    let far = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, y, z);
      if (x > 0.4) near = Math.min(near, r);
      if (x < -0.4) far = Math.max(far, r);
    }
    expect(near).toBeLessThan(far * 0.82);
    geo.dispose();
  });

  it("uses a 64×40 sphere for the round moons", () => {
    const geo = moonGeometry("Io");
    expect(geo.type).toBe("SphereGeometry");
    const params = (geo as { parameters?: { widthSegments?: number; heightSegments?: number } }).parameters;
    expect(params?.widthSegments).toBe(64);
    expect(params?.heightSegments).toBe(40);
    geo.dispose();
  });
});
