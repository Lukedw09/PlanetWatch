import { describe, expect, it } from "vitest";
import { distanceTickAlign } from "../src/diagrams";

describe("distance bar ticks", () => {
  it("pins the end labels inside the track so Earth and the right edge stay clear", () => {
    expect(distanceTickAlign(0)).toBe("start");
    expect(distanceTickAlign(0.5)).toBe("mid");
    expect(distanceTickAlign(1)).toBe("end");
  });
});
