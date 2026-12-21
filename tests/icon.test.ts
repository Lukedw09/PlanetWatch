import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("static orbits icon", () => {
  it("puts one planet on each ring, spaced around the sun", () => {
    const svg = readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8");
    expect(svg).toContain('fill="#05070b"');
    const rings = [...svg.matchAll(/<circle cx="64" cy="64" r="(18|31|46)"/g)].map((m) => Number(m[1]));
    expect(rings).toEqual([18, 31, 46]);
    const dots = [...svg.matchAll(/translate\(([\d.]+) ([\d.]+)\)/g)].map((m) => ({
      x: Number(m[1]),
      y: Number(m[2]),
    }));
    expect(dots).toHaveLength(3);
    const radii = dots.map((d) => Math.hypot(d.x - 64, d.y - 64)).sort((a, b) => a - b);
    expect(radii[0]).toBeCloseTo(18, 0);
    expect(radii[1]).toBeCloseTo(31, 0);
    expect(radii[2]).toBeCloseTo(46, 0);
    const angles = dots.map((d) => Math.atan2(-(d.y - 64), d.x - 64));
    for (let i = 0; i < angles.length; i++) {
      for (let j = i + 1; j < angles.length; j++) {
        let gap = Math.abs(angles[i]! - angles[j]!);
        if (gap > Math.PI) gap = Math.PI * 2 - gap;
        expect(gap).toBeGreaterThan(Math.PI / 2);
      }
    }
  });
});
