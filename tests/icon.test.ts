import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";

function paeth(left: number, up: number, upLeft: number): number {
  const p = left + up - upLeft;
  const pa = Math.abs(p - left);
  const pb = Math.abs(p - up);
  const pc = Math.abs(p - upLeft);
  if (pa <= pb && pa <= pc) return left;
  if (pb <= pc) return up;
  return upLeft;
}

/** Decode a non-interlaced 8-bit RGB PNG. Used to prove the install icons are opaque. */
function decodeRgbPng(buf: Buffer): { width: number; height: number; rgb: Uint8Array } {
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset + 12 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8] ?? 0;
      colorType = data[9] ?? 0;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  expect(bitDepth).toBe(8);
  expect(colorType).toBe(2);
  const inflated = inflateSync(Buffer.concat(idat));
  const stride = width * 3;
  const rgb = new Uint8Array(width * height * 3);
  let src = 0;
  const prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = inflated[src++] ?? 0;
    const row = inflated.subarray(src, src + stride);
    src += stride;
    const out = rgb.subarray(y * stride, (y + 1) * stride);
    for (let i = 0; i < stride; i++) {
      const left = i >= 3 ? (out[i - 3] ?? 0) : 0;
      const up = prev[i] ?? 0;
      const upLeft = i >= 3 ? (prev[i - 3] ?? 0) : 0;
      const raw = row[i] ?? 0;
      let value = raw;
      if (filter === 1) value = (raw + left) & 255;
      else if (filter === 2) value = (raw + up) & 255;
      else if (filter === 3) value = (raw + Math.floor((left + up) / 2)) & 255;
      else if (filter === 4) value = (raw + paeth(left, up, upLeft)) & 255;
      else if (filter !== 0) throw new Error(`unsupported png filter ${filter}`);
      out[i] = value;
    }
    prev.set(out);
  }
  return { width, height, rgb };
}

function pixel(rgb: Uint8Array, width: number, x: number, y: number): [number, number, number] {
  const i = (y * width + x) * 3;
  return [rgb[i] ?? 0, rgb[i + 1] ?? 0, rgb[i + 2] ?? 0];
}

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

const DARK: [number, number, number] = [5, 7, 11];

describe("home screen icons", () => {
  it("points iOS and the manifest at opaque PNGs, with maskable padding", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(html).toContain('<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png" />');
    const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")) as {
      icons: { src: string; sizes: string; type: string; purpose: string }[];
    };
    expect(manifest.icons).toEqual([
      { src: "./icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "./icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "./icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "./icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ]);

    const full = decodeRgbPng(readFileSync(new URL("../public/icon-512.png", import.meta.url)));
    const apple = decodeRgbPng(readFileSync(new URL("../public/apple-touch-icon.png", import.meta.url)));
    const small = decodeRgbPng(readFileSync(new URL("../public/icon-192.png", import.meta.url)));
    const mask = decodeRgbPng(readFileSync(new URL("../public/icon-maskable-512.png", import.meta.url)));
    expect(full.width).toBe(512);
    expect(full.height).toBe(512);
    expect(apple.width).toBe(180);
    expect(apple.height).toBe(180);
    expect(small.width).toBe(192);
    expect(small.height).toBe(192);
    expect(mask.width).toBe(512);
    expect(mask.height).toBe(512);

    for (const icon of [full, apple, small, mask]) {
      expect(pixel(icon.rgb, icon.width, 0, 0)).toEqual(DARK);
      expect(pixel(icon.rgb, icon.width, icon.width - 1, 0)).toEqual(DARK);
      expect(pixel(icon.rgb, icon.width, 0, icon.height - 1)).toEqual(DARK);
      expect(pixel(icon.rgb, icon.width, icon.width - 1, icon.height - 1)).toEqual(DARK);
      const sun = pixel(icon.rgb, icon.width, Math.floor(icon.width / 2), Math.floor(icon.height / 2));
      expect(sun[0]).toBeGreaterThan(220);
      expect(sun[1]).toBeGreaterThan(220);
      expect(sun[2]).toBeGreaterThan(200);
    }

    // Outer ice-blue planet in icon.svg, near the corner of the square.
    const planet = (size: number, scale = 1, offset = 0): [number, number] => [
      Math.round(offset + (85.6 / 128) * size * scale),
      Math.round(offset + (104.62 / 128) * size * scale),
    ];
    const [fx, fy] = planet(512);
    const fullPlanet = pixel(full.rgb, 512, fx, fy);
    expect(fullPlanet[2]).toBeGreaterThan(fullPlanet[0] + 40);

    const scale = 0.62;
    const inset = (512 - 512 * scale) / 2;
    const [mx, my] = planet(512, scale, inset);
    const moved = pixel(mask.rgb, 512, mx, my);
    expect(moved[2]).toBeGreaterThan(moved[0] + 40);
    expect(pixel(mask.rgb, 512, fx, fy)).toEqual(DARK);
    for (let i = 0; i < 48; i++) {
      expect(pixel(mask.rgb, 512, i, 256)).toEqual(DARK);
      expect(pixel(mask.rgb, 512, 511 - i, 256)).toEqual(DARK);
      expect(pixel(mask.rgb, 512, 256, i)).toEqual(DARK);
      expect(pixel(mask.rgb, 512, 256, 511 - i)).toEqual(DARK);
    }
  });
});
