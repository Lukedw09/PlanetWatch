import { describe, expect, it } from "vitest";
import { boxesOverlap, distanceClearsPlanet, leftColumnLayout, type Box } from "../src/layout";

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
  return [layout.orbit, layout.distance, layout.event, layout.moons, layout.phase, layout.dial].filter(
    (box) => box.w > 0 && box.h > 0,
  );
}

describe("left column layout", () => {
  it("keeps the distance bar, callout, moons, phase line, and compass from overlapping", () => {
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
        expect(layout.dial.w).toBe(layout.dial.h);
        const stackBottom = Math.max(layout.phase.y + layout.phase.h, layout.moons.y + layout.moons.h, layout.event.y + layout.event.h, layout.distance.y + layout.distance.h);
        expect(layout.dial.y).toBeGreaterThanOrEqual(stackBottom);
      }
    }
  });
});
