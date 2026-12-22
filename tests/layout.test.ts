import { describe, expect, it } from "vitest";
import { boxesOverlap, diagramSizes, distanceClearsPlanet, leftColumnLayout, type Box } from "../src/layout";

const VIEWPORTS = [
  [1440, 900],
  [1280, 800],
  [1280, 720],
] as const;

const CONTENTS = [
  { hasEvent: true, hasMoons: true },
  { hasEvent: true, hasMoons: false },
  { hasEvent: false, hasMoons: false },
];

function hudBoxes(layout: ReturnType<typeof leftColumnLayout>): Box[] {
  return [layout.orbit, layout.distance, layout.event, layout.moons, layout.dial].filter(
    (box) => box.w > 0 && box.h > 0,
  );
}

describe("left column layout", () => {
  it("keeps the distance bar, callout, moons, and compass from overlapping", () => {
    for (const [vw, vh] of VIEWPORTS) {
      for (const content of CONTENTS) {
        const layout = leftColumnLayout(vw, vh, content);
        const boxes = hudBoxes(layout);
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            expect(boxesOverlap(boxes[i]!, boxes[j]!), `${vw}x${vh} ${JSON.stringify(content)}`).toBe(false);
          }
          expect(boxesOverlap(boxes[i]!, layout.controls), `controls ${vw}x${vh}`).toBe(false);
          expect(boxesOverlap(boxes[i]!, layout.readout), `readout ${vw}x${vh}`).toBe(false);
        }
        expect(distanceClearsPlanet(layout, vw)).toBe(true);
        expect(layout.dial.y + layout.dial.h).toBeLessThanOrEqual(vh - 36);
        expect(layout.controls.x - (layout.dial.x + layout.dial.w)).toBeGreaterThanOrEqual(24);
        expect(layout.dial.w).toBe(layout.dial.h);
        expect(layout.dial.w).toBeGreaterThanOrEqual(220);
        expect(layout.dial.w).toBeLessThanOrEqual(240);
        const stackBottom = Math.max(layout.moons.y + layout.moons.h, layout.event.y + layout.event.h, layout.distance.y + layout.distance.h);
        expect(layout.dial.y).toBeGreaterThanOrEqual(stackBottom + 6);
        expect(layout.distance.y).toBeGreaterThanOrEqual(layout.orbit.y + layout.orbit.h + 6);
        expect(layout.orbit.y).toBeGreaterThanOrEqual(46);
      }
    }
  });

  it("uses one orbit size and one compass size whether or not the planet has moons", () => {
    for (const [vw, vh] of VIEWPORTS) {
      const layouts = CONTENTS.map((content) => leftColumnLayout(vw, vh, content));
      const [first] = layouts;
      for (const layout of layouts) {
        expect(layout.orbit).toEqual(first!.orbit);
        expect(layout.dial).toEqual(first!.dial);
      }
      expect(first!.dial.w).toBe(first!.dial.h);
      expect(first!.dial.w).toBe(240);
      expect(first!.orbit.h).toBeGreaterThanOrEqual(200);
      expect(first!.orbit.h).toBeLessThanOrEqual(228);
      expect(first!.orbit.w).toBeGreaterThan(first!.dial.w);
    }
    for (const [vw, vh] of [[1440, 900], [1280, 800]] as const) {
      const desktop = leftColumnLayout(vw, vh, { hasEvent: true, hasMoons: true });
      expect(desktop.dial.w).toBe(240);
      expect(desktop.dial.h).toBe(240);
      expect(desktop.orbit.h).toBe(228);
    }
  });

  it("keeps a medium orbit and a large compass, shrinking the orbit before the dial", () => {
    expect(diagramSizes(640, 360)).toEqual({ orbitH: 228, dial: 240 });
    expect(diagramSizes(542, 340)).toEqual({ orbitH: 228, dial: 240 });
    const tight = diagramSizes(460, 340);
    expect(tight.dial).toBe(240);
    expect(tight.orbitH).toBe(220);
    expect(tight.orbitH + tight.dial).toBeLessThanOrEqual(460);
  });
});
