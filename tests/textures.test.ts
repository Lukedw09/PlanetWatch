import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { JUPITER_GRS_TEXTURE_LON } from "../src/ephemeris";
import { MOON_TEXTURES } from "../src/moons";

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

function webpSize(buf: Buffer): { width: number; height: number } {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") {
    throw new Error("not a WebP");
  }
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const tag = buf.toString("ascii", offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const data = offset + 8;
    if (tag === "VP8X" && size >= 10) {
      return { width: 1 + buf.readUIntLE(data + 4, 3), height: 1 + buf.readUIntLE(data + 7, 3) };
    }
    if (tag === "VP8 " && size >= 10) {
      const start = data + 3;
      return {
        width: buf.readUInt16LE(start + 3) & 0x3fff,
        height: buf.readUInt16LE(start + 5) & 0x3fff,
      };
    }
    offset = data + size + (size & 1);
  }
  throw new Error("WebP size not found");
}

describe("bundled planet maps", () => {
  const fourK = ["jupiter.jpg", "mars.jpg", "mercury.jpg", "venus.jpg", "saturn.jpg", "mercury_bump.jpg"];
  for (const name of fourK) {
    it(`${name} is a 4096×2048 map`, () => {
      const size = jpegSize(readFileSync(new URL(`../public/textures/${name}`, import.meta.url)));
      expect(size).toEqual({ width: 4096, height: 2048 });
    });
  }

  it("ships 2K Earth day and night maps from the same texture set", () => {
    expect(jpegSize(readFileSync(new URL("../public/textures/earth.jpg", import.meta.url)))).toEqual({
      width: 2048,
      height: 1024,
    });
    expect(jpegSize(readFileSync(new URL("../public/textures/earth_night.jpg", import.meta.url)))).toEqual({
      width: 2048,
      height: 1024,
    });
  });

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

describe("spacecraft moon maps", () => {
  const galilean = ["io", "europa", "ganymede", "callisto"];
  const smaller = ["tethys", "dione", "rhea", "titan", "phobos", "deimos"];

  for (const name of galilean) {
    it(`${name}.webp is a 2048×1024 map`, () => {
      const size = webpSize(readFileSync(new URL(`../public/textures/moons/${name}.webp`, import.meta.url)));
      expect(size).toEqual({ width: 2048, height: 1024 });
    });
  }

  for (const name of smaller) {
    it(`${name}.webp is a 1024×512 map`, () => {
      const size = webpSize(readFileSync(new URL(`../public/textures/moons/${name}.webp`, import.meta.url)));
      expect(size).toEqual({ width: 1024, height: 512 });
    });
  }

  it("ships a bump map for every cratered moon and none for Titan", () => {
    expect(MOON_TEXTURES).toHaveLength(10);
    for (const moon of MOON_TEXTURES) {
      if (moon.name === "Titan") {
        expect(moon.bumpUrl).toBeNull();
        continue;
      }
      expect(moon.bumpUrl).toBeTruthy();
      const bump = webpSize(readFileSync(new URL(`../public${moon.bumpUrl}`, import.meta.url)));
      const color = webpSize(readFileSync(new URL(`../public${moon.url}`, import.meta.url)));
      expect(bump).toEqual(color);
      expect(moon.bumpScale).toBeGreaterThan(0);
      expect(moon.bumpScale).toBeLessThan(0.12);
    }
  });
});
