import { describe, expect, it } from "vitest";
import { leaderLine, placeExplainCard } from "../src/callout";
import { seeingSentence } from "../src/copy";
import { formatWhen, type PlanetSnapshot } from "../src/ephemeris";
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

  it("titles the Earth sunrise popup Sunrise rather than Rise", () => {
    const copy = popupCopy("rise", "6:54 AM", "Los Angeles", "Earth", "earth");
    expect(copy.subtitle).toBe("Sunrise");
    expect(copy.body).toMatch(/Sun rises at Los Angeles/);
    expect(copy.body).not.toMatch(/climbs above the horizon/);
  });

  it("draws a leader only when the card and the value are apart", () => {
    const line = leaderLine({ x: 10, y: 10, w: 40, h: 16 }, { x: 200, y: 80, w: 120, h: 80 });
    expect(line).not.toBeNull();
    expect(line!.x2).toBe(200);
    expect(leaderLine({ x: 10, y: 10, w: 80, h: 40 }, { x: 20, y: 12, w: 40, h: 20 })).toBeNull();
  });

  it("lands the leader on the card's right edge when the card sits left of a low readout", () => {
    const anchor = { x: 1100, y: 760, w: 140, h: 28 };
    const card = { x: 720, y: 400, w: 340, h: 320 };
    const line = leaderLine(anchor, card);
    expect(line).not.toBeNull();
    expect(line!.x2).toBe(card.x + card.w);
    expect(line!.y2).toBeGreaterThan(card.y + 8);
    expect(line!.y2).toBeLessThan(card.y + card.h - 8);
  });
});

describe("explainer placement", () => {
  const controls = { x: 450, y: 748, w: 540, h: 140 };

  it("keeps a tall card above the bottom time bar", () => {
    const placed = placeExplainCard({
      anchor: { x: 1180, y: 700, w: 150, h: 32 },
      cardWidth: 340,
      cardHeight: 320,
      viewportW: 1440,
      viewportH: 900,
      controls,
    });
    expect(placed.top + Math.min(320, placed.maxHeight)).toBeLessThanOrEqual(controls.y - 12);
    expect(placed.left).toBeGreaterThanOrEqual(12);
    expect(placed.left + placed.width).toBeLessThanOrEqual(1440 - 12);
    const line = leaderLine(
      { x: 1180, y: 700, w: 150, h: 32 },
      { x: placed.left, y: placed.top, w: placed.width, h: Math.min(320, placed.maxHeight) },
    );
    expect(line!.x2).toBeCloseTo(placed.left + placed.width, 0);
  });

  it("stays above the time bar at 1280×800 for a lower row", () => {
    const bar = { x: 370, y: 640, w: 540, h: 148 };
    const placed = placeExplainCard({
      anchor: { x: 1000, y: 690, w: 160, h: 30 },
      cardWidth: 340,
      cardHeight: 300,
      viewportW: 1280,
      viewportH: 800,
      controls: bar,
    });
    expect(placed.top + Math.min(300, placed.maxHeight)).toBeLessThanOrEqual(bar.y - 12);
  });

  it("does not park a narrow-viewport card inside the side controls", () => {
    const bar = { x: 214, y: 430, w: 164, h: 390 };
    const placed = placeExplainCard({
      anchor: { x: 18, y: 560, w: 150, h: 28 },
      cardWidth: 340,
      cardHeight: 280,
      viewportW: 390,
      viewportH: 844,
      controls: bar,
    });
    const h = Math.min(280, placed.maxHeight);
    const overlaps =
      placed.left < bar.x + bar.w &&
      placed.left + placed.width > bar.x &&
      placed.top < bar.y + bar.h &&
      placed.top + h > bar.y;
    expect(overlaps).toBe(false);
    expect(placed.top).toBeGreaterThanOrEqual(12);
    expect(placed.top + h).toBeLessThanOrEqual(844 - 12);
  });
});

describe("below-horizon seeing copy", () => {
  const rise = new Date("2026-12-22T05:07:00Z");
  const best = new Date("2026-12-22T11:56:00Z");
  const zone = "America/Los_Angeles";

  function jupiter(partial: Partial<PlanetSnapshot>): PlanetSnapshot {
    return {
      id: "jupiter",
      name: "Jupiter",
      elongationDeg: 48,
      altitudeDeg: -42,
      azimuthDeg: 80,
      moonEvent: null,
      rise,
      best,
      ...partial,
    } as PlanetSnapshot;
  }

  it("cites the rise time, not the best hour, when the planet is below the horizon", () => {
    const riseLocal = formatWhen(rise, zone)!.local;
    const bestLocal = formatWhen(best, zone)!.local;
    expect(riseLocal).not.toBe(bestLocal);
    const line = seeingSentence("eye", jupiter({}), zone);
    expect(line).toContain(`below the horizon until it rises around ${riseLocal}`);
    expect(line).not.toContain(bestLocal);
    expect(line).not.toContain("until about");
  });

  it("does not pretend the best hour is the rise when rise is unknown", () => {
    const line = seeingSentence("eye", jupiter({ rise: null }), zone);
    expect(line).toContain("best look around");
    expect(line).toContain(formatWhen(best, zone)!.local);
    expect(line).not.toContain("until it rises");
    expect(line).not.toContain("until about");
  });
});