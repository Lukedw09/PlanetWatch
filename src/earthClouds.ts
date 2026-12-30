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

/**
 * Turn a true-color pixel into cloud opacity.
 * Bright, low-saturation pixels read as cloud; oceans and most land drop out.
 */
export function earthCloudAlpha(r: number, g: number, b: number, a: number, latDeg: number): number {
  if (a < 8 || r + g + b < 28) return 0;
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
  const data = pixels.data;
  for (let y = 0; y < height; y++) {
    const lat = 90 - ((y + 0.5) / height) * 180;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const alpha = earthCloudAlpha(data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!, lat);
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  const coverage = cloudCoverage(data);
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
