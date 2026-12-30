/** Live Earth clouds fade out once the clock is scrubbed away from now. */
export const EARTH_CLOUD_FADE_START_H = 1;
export const EARTH_CLOUD_FADE_END_H = 6;
export const EARTH_CLOUD_LAYER = "VIIRS_NOAA20_CorrectedReflectance_TrueColor";
export const EARTH_CLOUD_RADIUS = 1.008;

const GIBS_WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi";

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Opacity of today's cloud map for a simulation clock, 1 near live and 0 after ~6 h. */
export function earthCloudOpacity(simMs: number, nowMs: number): number {
  if (!Number.isFinite(simMs) || !Number.isFinite(nowMs)) return 0;
  const hours = Math.abs(simMs - nowMs) / 3_600_000;
  if (hours <= EARTH_CLOUD_FADE_START_H) return 1;
  if (hours >= EARTH_CLOUD_FADE_END_H) return 0;
  return 1 - smoothstep(EARTH_CLOUD_FADE_START_H, EARTH_CLOUD_FADE_END_H, hours);
}

/** UTC dates to try, newest first, when the latest daily composite is still empty. */
export function earthCloudDates(now: Date, days = 6): string[] {
  const out: string[] = [];
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  for (let i = 0; i < days; i++) {
    out.push(new Date(start - i * 86_400_000).toISOString().slice(0, 10));
  }
  return out;
}

/** NASA GIBS equirectangular true-color map. CORS is open, so the browser can fetch it directly. */
export function earthCloudImageUrl(date: string, width = 2048, height = 1024): string {
  const params = new URLSearchParams({
    SERVICE: "WMS",
    REQUEST: "GetMap",
    VERSION: "1.1.1",
    LAYERS: EARTH_CLOUD_LAYER,
    STYLES: "",
    FORMAT: "image/png",
    TRANSPARENT: "TRUE",
    SRS: "EPSG:4326",
    BBOX: "-180,-90,180,90",
    WIDTH: String(width),
    HEIGHT: String(height),
    TIME: date,
  });
  return `${GIBS_WMS}?${params.toString()}`;
}

/** True when a GIBS pixel is transparent or polar-night / swath no-data. */
export function earthCloudMissing(r: number, g: number, b: number, a: number): boolean {
  return a < 8 || r + g + b < 28;
}

/**
 * Turn a true-color pixel into cloud opacity.
 * Bright, low-saturation pixels read as cloud; oceans and most land drop out.
 * Polar ice is thinned so a bright ice sheet is not painted as a solid cloud cap.
 */
export function earthCloudAlpha(r: number, g: number, b: number, a: number, latDeg: number): number {
  if (earthCloudMissing(r, g, b, a)) return 0;
  const bright = (r + g + b) / 3;
  const sat = Math.max(r, g, b) - Math.min(r, g, b);
  let white = Math.max(0, (bright - 140) / 80) * Math.max(0, 1 - sat / 55);
  const alat = Math.abs(latDeg);
  if (alat > 70) white *= Math.max(0, (84 - alat) / 14);
  return clamp01(white);
}

export function cloudCoverage(alpha: ArrayLike<number>, stride = 4): number {
  let cloudy = 0;
  let total = 0;
  for (let i = 3; i < alpha.length; i += stride) {
    total += 1;
    if ((alpha[i] ?? 0) > 20) cloudy += 1;
  }
  return total ? cloudy / total : 0;
}

function hash3(ix: number, iy: number, iz: number): number {
  let n = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(iz | 0, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise3(x: number, y: number, z: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const tx = fade(x - x0);
  const ty = fade(y - y0);
  const tz = fade(z - z0);
  const n000 = hash3(x0, y0, z0);
  const n100 = hash3(x0 + 1, y0, z0);
  const n010 = hash3(x0, y0 + 1, z0);
  const n110 = hash3(x0 + 1, y0 + 1, z0);
  const n001 = hash3(x0, y0, z0 + 1);
  const n101 = hash3(x0 + 1, y0, z0 + 1);
  const n011 = hash3(x0, y0 + 1, z0 + 1);
  const n111 = hash3(x0 + 1, y0 + 1, z0 + 1);
  const nx00 = lerp(n000, n100, tx);
  const nx10 = lerp(n010, n110, tx);
  const nx01 = lerp(n001, n101, tx);
  const nx11 = lerp(n011, n111, tx);
  return lerp(lerp(nx00, nx10, ty), lerp(nx01, nx11, ty), tz);
}

/**
 * Soft fBm cloud opacity on the sphere.
 * Sampling in 3D keeps the field continuous across the dateline and both poles.
 */
export function proceduralCloudAlpha(latDeg: number, lonDeg: number): number {
  const lat = (latDeg * Math.PI) / 180;
  const lon = (lonDeg * Math.PI) / 180;
  const clat = Math.cos(lat);
  const x = clat * Math.cos(lon);
  const y = Math.sin(lat);
  const z = clat * Math.sin(lon);
  let amp = 1;
  let freq = 4.6;
  let sum = 0;
  let norm = 0;
  for (let octave = 0; octave < 6; octave++) {
    sum += amp * valueNoise3(x * freq + 17.2, y * freq - 9.4, z * freq + 4.7);
    norm += amp;
    amp *= 0.55;
    freq *= 2.08;
  }
  const n = sum / Math.max(norm, 1e-6);
  const billow = 1 - Math.abs(n * 2 - 1);
  return smoothstep(0.5, 0.8, n * 0.42 + billow * 0.58);
}

function blurWrapX(src: Float32Array, width: number, height: number, radius: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const span = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      sum += src[row + ((k + width) % width)]!;
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / span;
      const leave = (x - radius + width) % width;
      const enter = (x + radius + 1) % width;
      sum += src[row + enter]! - src[row + leave]!;
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      const yy = Math.max(0, Math.min(height - 1, k));
      sum += tmp[yy * width + x]!;
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / span;
      const leave = Math.max(0, y - radius);
      const enter = Math.min(height - 1, y + radius + 1);
      sum += tmp[enter * width + x]! - tmp[leave * width + x]!;
    }
  }
  return out;
}

function latLonAt(x: number, y: number, width: number, height: number): { lat: number; lon: number } {
  return {
    lat: 90 - ((y + 0.5) / height) * 180,
    lon: -180 + ((x + 0.5) / width) * 360,
  };
}

/**
 * Replace no-data pixels (polar night caps and dark swath gaps) with procedural clouds.
 * The blend uses a wide validity mask so neither pole keeps a hard circular edge.
 */
export function fillCloudGaps(source: ArrayLike<number>, width: number, height: number): Uint8ClampedArray {
  const count = width * height;
  const sat = new Float32Array(count);
  const valid = new Float32Array(count);
  let bandSum = 0;
  let bandWeight = 0;

  for (let y = 0; y < height; y++) {
    const { lat } = latLonAt(0, y, width, height);
    const alat = Math.abs(lat);
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const r = source[i] ?? 0;
      const g = source[i + 1] ?? 0;
      const b = source[i + 2] ?? 0;
      const a = source[i + 3] ?? 0;
      if (earthCloudMissing(r, g, b, a)) continue;
      const alpha = earthCloudAlpha(r, g, b, a, lat);
      sat[p] = alpha;
      valid[p] = 1;
      if (alat >= 48 && alat <= 72) {
        bandSum += alpha;
        bandWeight += 1;
      }
    }
  }

  const radius = Math.max(4, Math.round(height / 64));
  const coverRadius = Math.max(8, Math.round(height / 16));
  const validBlur = blurWrapX(valid, width, height, Math.max(12, Math.round(height / 10)));
  const bandMean = bandWeight ? Math.min(0.46, Math.max(0.2, bandSum / bandWeight)) : 0.34;
  const satCover = blurWrapX(sat, width, height, coverRadius);
  const validCover = blurWrapX(valid, width, height, coverRadius);

  // Pull neighboring cloud opacity into every no-data pixel so the polar caps
  // and swath gaps continue the surrounding field instead of ending on a seam.
  const field = new Float32Array(count);
  for (let i = 0; i < count; i++) field[i] = valid[i]! > 0.5 ? sat[i]! : bandMean;
  const passes = Math.max(8, Math.round(height / 36));
  for (let pass = 0; pass < passes; pass++) {
    const blurred = blurWrapX(field, width, height, radius);
    for (let i = 0; i < count; i++) {
      if (valid[i]! < 0.5) field[i] = blurred[i]!;
    }
  }
  const healed = blurWrapX(field, width, height, Math.max(1, Math.round(radius / 2)));

  const proc = new Float32Array(count);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const { lat, lon } = latLonAt(x, y, width, height);
      proc[y * width + x] = proceduralCloudAlpha(lat, lon);
    }
  }
  const procBlur = blurWrapX(proc, width, height, 1);

  const out = new Uint8ClampedArray(count * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 4;
      const coverage = validBlur[p]!;
      const local = validCover[p]! > 0.02 ? satCover[p]! / validCover[p]! : healed[p]!;
      const density = Math.max(bandMean * 0.78, Math.min(0.68, local * 0.55 + healed[p]! * 0.45));
      // Same spherical noise at both poles, scaled to nearby satellite coverage
      // so a winter cap or swath hole never falls back to an empty dark disk.
      const synth = clamp01(Math.max(0.5, Math.min(0.8, density * (0.62 + 0.7 * procBlur[p]!))));
      let alpha = sat[p]!;
      if (valid[p]! < 0.5) {
        alpha = synth;
      } else if (coverage < 0.999) {
        const feather = (1 - smoothstep(0.18, 0.999, coverage)) * 0.92;
        alpha = clamp01(lerp(sat[p]!, sat[p]! * 0.22 + synth * 0.78, feather));
      }
      out[i] = 255;
      out[i + 1] = 255;
      out[i + 2] = 255;
      out[i + 3] = Math.round(alpha * 255);
    }
  }
  return out;
}

function loadImage(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const onAbort = () => {
      img.src = "";
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    img.onload = () => {
      signal.removeEventListener("abort", onAbort);
      resolve(img);
    };
    img.onerror = () => {
      signal.removeEventListener("abort", onAbort);
      reject(new Error("cloud image failed"));
    };
    img.src = url;
  });
}

function extractClouds(img: HTMLImageElement): HTMLCanvasElement | null {
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;
  if (width < 8 || height < 4) return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, width, height);
  const filled = fillCloudGaps(pixels.data, width, height);
  pixels.data.set(filled);
  const coverage = cloudCoverage(pixels.data);
  if (coverage < 0.03 || coverage > 0.78) return null;
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

/** Fetch the newest usable GIBS composite and return a white cloud canvas, or null. */
export async function loadEarthCloudCanvas(now = new Date(), timeoutMs = 12000): Promise<HTMLCanvasElement | null> {
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (const date of earthCloudDates(now)) {
      try {
        const img = await loadImage(earthCloudImageUrl(date), controller.signal);
        const canvas = extractClouds(img);
        if (canvas) return canvas;
      } catch {
        if (controller.signal.aborted) return null;
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
