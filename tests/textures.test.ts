import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JUPITER_GRS_TEXTURE_LON } from "../src/ephemeris";
import { MOON_ASSETS } from "../src/moons";

function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1] ?? 0;
    if (marker === 0xd8 || marker === 0xd9) {
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error("JPEG size not found");
}

function pngSize(buf: Buffer): { width: number; height: number } {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("bundled planet maps", () => {
  const fourK = ["jupiter.jpg", "mars.jpg", "mercury.jpg", "venus.jpg", "saturn.jpg", "mercury_bump.jpg"];
  for (const name of fourK) {
    it(`${name} is a 4096×2048 map`, () => {
      const size = jpegSize(readFileSync(new URL(`../public/textures/${name}`, import.meta.url)));
      expect(size).toEqual({ width: 4096, height: 2048 });
    });
  }

  it("keeps Uranus and Neptune at 2K and Mars relief at 2K", () => {
    expect(jpegSize(readFileSync(new URL("../public/textures/uranus.jpg", import.meta.url)))).toEqual({
      width: 2048,
      height: 1024,
    });
    expect(jpegSize(readFileSync(new URL("../public/textures/neptune.jpg", import.meta.url)))).toEqual({
      width: 2048,
      height: 1024,
    });
    expect(jpegSize(readFileSync(new URL("../public/textures/mars_bump.jpg", import.meta.url)))).toEqual({
      width: 2048,
      height: 1024,
    });
  });

  it("ships a wide Saturn ring transparency strip", () => {
    const size = pngSize(readFileSync(new URL("../public/textures/saturn_ring_alpha.png", import.meta.url)));
    expect(size.width).toBeGreaterThanOrEqual(4096);
    expect(size.height).toBeGreaterThanOrEqual(64);
  });

  it("records where the Great Red Spot sits in the Jupiter map", () => {
    expect(JUPITER_GRS_TEXTURE_LON).toBeGreaterThan(120);
    expect(JUPITER_GRS_TEXTURE_LON).toBeLessThan(150);
  });
});

describe("bundled moon maps", () => {
  it("matches each moon's equirectangular size and stays small enough to lazy-load", () => {
    let total = 0;
    for (const asset of Object.values(MOON_ASSETS)) {
      const color = readFileSync(new URL(`../public/textures/moons/${asset.map}`, import.meta.url));
      expect(jpegSize(color)).toEqual({ width: asset.width, height: asset.height });
      total += color.length;
      if (asset.bump) {
        const bump = readFileSync(new URL(`../public/textures/moons/${asset.bump}`, import.meta.url));
        expect(jpegSize(bump)).toEqual({ width: asset.bumpWidth, height: asset.bumpHeight });
        total += bump.length;
      }
    }
    expect(total).toBeLessThan(2.5 * 1024 * 1024);
    expect(total).toBeGreaterThan(0.8 * 1024 * 1024);
  });
});
