import { describe, expect, it } from "vitest";
import { leaderLine } from "../src/callout";
import { explanation, popupCopy } from "../src/explain";

const IDS = [
  "visibility",
  "altitude",
  "azimuth",
  "rise",
  "transit",
  "set",
  "best",
  "magnitude",
  "diameter",
  "illumination",
  "pole",
  "distance",
  "lighttime",
  "elongation",
  "grs",
  "moonevent",
  "ringtilt",
  "ringspan",
  "opposition",
  "greatest",
  "sky",
  "finder",
];

describe("readout explainers", () => {
  it("has plain-language copy for every readout metric", () => {
    for (const id of IDS) {
      const text = explanation(id, "Los Angeles", "Jupiter");
      expect(text.title.length).toBeGreaterThan(2);
      expect(text.body.length).toBeGreaterThan(80);
      expect(text.body).not.toMatch(/TODO|lorem/i);
    }
  });

  it("uses the current value as the card title", () => {
    const copy = popupCopy("magnitude", "−2.4", "Los Angeles", "Jupiter");
    expect(copy.title).toBe("−2.4");
    expect(copy.subtitle).toBe("Magnitude");
    expect(copy.body).toContain("Jupiter");
  });

  it("draws a leader only when the card and the value are apart", () => {
    const line = leaderLine({ x: 10, y: 10, w: 40, h: 16 }, { x: 200, y: 80, w: 120, h: 80 });
    expect(line).not.toBeNull();
    expect(leaderLine({ x: 10, y: 10, w: 80, h: 40 }, { x: 20, y: 12, w: 40, h: 20 })).toBeNull();
  });
});