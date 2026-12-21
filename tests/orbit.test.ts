import { describe, expect, it } from "vitest";
import { diagramOrbitRadii } from "../src/diagrams";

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
