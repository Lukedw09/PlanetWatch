import { describe, expect, it } from "vitest";
import { ClampToEdgeWrapping, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, Vector3 } from "three";
import {
  DEIMOS_SPEC,
  MOON_ASSETS,
  PHOBOS_SPEC,
  ROUND_MOON_SEGMENTS,
  buildPotato,
  configureMoonTexture,
  moonGeometry,
  semiAxes,
  shapeRelief,
} from "../src/moons";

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
});

describe("round moon detail", () => {
  it("builds round moons smooth enough to read up close", () => {
    const geo = moonGeometry("Io");
    const count = geo.getAttribute("position").count;
    expect(count).toBe((ROUND_MOON_SEGMENTS.width + 1) * (ROUND_MOON_SEGMENTS.height + 1));
    expect(count).toBeGreaterThan(2000);
    geo.dispose();
  });

  it("lists a spacecraft map for every moon and a bump for the cratered ones", () => {
    expect(Object.keys(MOON_ASSETS).sort()).toEqual(
      ["Callisto", "Deimos", "Dione", "Europa", "Ganymede", "Io", "Phobos", "Rhea", "Tethys", "Titan"].sort(),
    );
    expect(MOON_ASSETS.Titan.bump).toBeNull();
    expect(MOON_ASSETS.Io.bumpScale).toBeGreaterThan(0);
    expect(MOON_ASSETS.Europa.bumpScale).toBeLessThan(MOON_ASSETS.Callisto.bumpScale);
  });

  it("wraps moon maps across the date line and keeps bump maps linear", () => {
    const color = new Texture();
    configureMoonTexture(color, "color");
    expect(color.wrapS).toBe(RepeatWrapping);
    expect(color.wrapT).toBe(ClampToEdgeWrapping);
    expect(color.colorSpace).toBe(SRGBColorSpace);
    const bump = new Texture();
    configureMoonTexture(bump, "bump");
    expect(bump.wrapS).toBe(RepeatWrapping);
    expect(bump.colorSpace).toBe(NoColorSpace);
    color.dispose();
    bump.dispose();
  });
});
