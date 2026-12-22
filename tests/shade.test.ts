import { describe, expect, it } from "vitest";
import { terminatorShade, terminatorSoftness } from "../src/shade";
import type { PlanetId } from "../src/ephemeris";

const PLANETS: PlanetId[] = ["mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune"];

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
      expect(terminatorShade(-1, soft)).toBeLessThan(0.12);
    }
  });

  it("has no flat gray shelf across the terminator", () => {
    for (const soft of [0.055, 0.1, 0.36]) {
      const rise = terminatorShade(0.04, soft) - terminatorShade(-0.04, soft);
      expect(rise).toBeGreaterThan(0.015);
    }
  });

  it("gives Venus a wider twilight than Mercury", () => {
    const venus = terminatorShade(-0.18, terminatorSoftness("venus"));
    const mercury = terminatorShade(-0.18, terminatorSoftness("mercury"));
    expect(venus).toBeGreaterThan(mercury + 0.05);
    expect(terminatorSoftness("venus")).toBeGreaterThan(terminatorSoftness("mars"));
    expect(terminatorSoftness("mars")).toBeGreaterThan(terminatorSoftness("mercury"));
  });
});
