import { describe, expect, it } from "vitest";
import {
  NIGHT_FLOOR,
  SHADER_NIGHT_FLOOR,
  terminatorShade,
  terminatorSoftness,
} from "../src/shade";
import type { PlanetId } from "../src/ephemeris";

const PLANETS: PlanetId[] = ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"];


const SOFTNESS: Record<PlanetId, { min: number; max: number }> = {
  mercury: { min: 0.04, max: 0.06 },
  venus: { min: 0.18, max: 0.22 },
  mars: { min: 0.1, max: 0.12 },
  jupiter: { min: 0.14, max: 0.18 },
  saturn: { min: 0.14, max: 0.18 },
  uranus: { min: 0.14, max: 0.18 },
  neptune: { min: 0.14, max: 0.18 },
};

describe("terminator shade", () => {
  it("is continuous and strictly rising from night to day", () => {
    for (const id of PLANETS) {
      const soft = terminatorSoftness(id);
      let prev = -1;
      for (let i = 0; i <= 80; i++) {
        const mu = -1 + (2 * i) / 80;
        const shade = terminatorShade(mu, soft);
        expect(shade).toBeGreaterThan(prev);
        expect(shade).toBeGreaterThan(0);
        expect(shade).toBeLessThanOrEqual(1);
        prev = shade;
      }
      expect(terminatorShade(1, soft)).toBeGreaterThan(0.95);
      expect(terminatorShade(-1, soft)).toBeLessThan(0.04);
    }
  });

  it("has no flat gray shelf across the terminator", () => {
    for (const soft of [0.055, 0.1, 0.2]) {
      const rise = terminatorShade(0.04, soft) - terminatorShade(-0.04, soft);
      expect(rise).toBeGreaterThan(0.015);
    }
  });

  it("keeps realistic twilight widths for all seven planets", () => {
    for (const id of PLANETS) {
      const soft = terminatorSoftness(id);
      expect(soft).toBeGreaterThanOrEqual(SOFTNESS[id].min);
      expect(soft).toBeLessThanOrEqual(SOFTNESS[id].max);
    }
    expect(terminatorSoftness("venus")).toBeGreaterThan(terminatorSoftness("mars"));
    expect(terminatorSoftness("mars")).toBeGreaterThan(terminatorSoftness("mercury"));
    expect(terminatorSoftness("venus")).toBeGreaterThan(terminatorSoftness("jupiter"));
  });

  it("gives Venus a wider twilight than Mercury without flooding the nightside", () => {
    const venusSoft = terminatorSoftness("venus");
    const mercurySoft = terminatorSoftness("mercury");
    const venus = terminatorShade(-0.08, venusSoft);
    const mercury = terminatorShade(-0.08, mercurySoft);
    expect(venus).toBeGreaterThan(mercury);
    expect(terminatorShade(-0.9, venusSoft)).toBeLessThan(0.02);
    expect(terminatorShade(-0.18, venusSoft)).toBeLessThan(0.05);
  });

  it("keeps the deep nightside dark on every planet, including Venus at 3% illumination", () => {
    expect(NIGHT_FLOOR).toBeLessThanOrEqual(0.02);
    expect(SHADER_NIGHT_FLOOR).toBeLessThan(NIGHT_FLOOR);
    expect(SHADER_NIGHT_FLOOR).toBeGreaterThan(0);
    for (const id of PLANETS) {
      const shade = terminatorShade(-0.9, terminatorSoftness(id));
      expect(shade).toBeLessThan(0.02);
      expect(shade).toBeGreaterThan(0);
    }
  });
});
