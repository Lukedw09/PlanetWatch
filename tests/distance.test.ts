import { describe, expect, it } from "vitest";
import { distanceCaption, distanceTickAlign, maxDistancePct } from "../src/diagrams";

describe("distance bar ticks", () => {
  it("pins the end labels inside the track so Earth and the right edge stay clear", () => {
    expect(distanceTickAlign(0)).toBe("start");
    expect(distanceTickAlign(0.5)).toBe("mid");
    expect(distanceTickAlign(1)).toBe("end");
  });
});

describe("distance bar caption", () => {
  it("appends the rounded percent of max Earth distance, clamped to 0–100", () => {
    expect(maxDistancePct(1.59, 2.7)).toBe(59);
    expect(maxDistancePct(6.5, 6.5)).toBe(100);
    expect(maxDistancePct(7.0, 6.5)).toBe(100);
    expect(maxDistancePct(-0.2, 6.5)).toBe(0);
    expect(maxDistancePct(1.59, 0)).toBe(0);
    expect(distanceCaption(1.59, 238e6, 2.7)).toBe("1.59 AU · 238 million km · 59% of max distance");
    expect(distanceCaption(4.63, 693e6, 6.5)).toBe("4.63 AU · 693 million km · 71% of max distance");
  });
});
