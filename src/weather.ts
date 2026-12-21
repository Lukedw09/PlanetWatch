export interface WeatherNow {
  ok: true;
  tempC: number;
  tempF: number;
  cloud: number;
  code: number;
  timezone: string;
}

export interface WeatherOff {
  ok: false;
}

export type Weather = WeatherNow | WeatherOff;

export async function fetchWeather(lat: number, lon: number, signal?: AbortSignal): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,cloud_cover,weather_code&timezone=auto`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return { ok: false };
    const data = (await res.json()) as {
      timezone?: string;
      current?: { temperature_2m?: number; cloud_cover?: number; weather_code?: number };
    };
    const cur = data.current;
    if (!cur || typeof cur.temperature_2m !== "number" || typeof cur.weather_code !== "number") {
      return { ok: false };
    }
    const tempC = cur.temperature_2m;
    return {
      ok: true,
      tempC,
      tempF: tempC * 9 / 5 + 32,
      cloud: typeof cur.cloud_cover === "number" ? cur.cloud_cover : 0,
      code: cur.weather_code,
      timezone: data.timezone || "UTC",
    };
  } catch {
    return { ok: false };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export function formatTemps(w: Weather): { f: string; c: string } {
  if (!w.ok) return { f: "—", c: "offline" };
  return { f: `${Math.round(w.tempF)}°F`, c: `${Math.round(w.tempC)}°C` };
}

/** Compact inline SVG for a WMO weather code. */
export function weatherSvg(code: number | null): string {
  const sun = `<circle cx="8" cy="8" r="3.1" fill="#f8f090"/><g stroke="#f8f090" stroke-width="1.2" stroke-linecap="round"><path d="M8 2.2v1.6M8 12.2v1.6M2.2 8h1.6M12.2 8h1.6M4 4l1.1 1.1M10.9 10.9l1.1 1.1M12 4l-1.1 1.1M5.1 10.9L4 12"/></g>`;
  const cloud = `<path fill="#d5dde6" d="M6.2 16.5h9.2a3.3 3.3 0 0 0 .4-6.6 4.2 4.2 0 0 0-8.1-1.1 2.8 2.8 0 0 0-1.5 5.2z"/>`;
  if (code == null) {
    return `<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="#787878" stroke-width="1.4" stroke-dasharray="2.4 2"/></svg>`;
  }
  let body = cloud;
  if (code === 0) body = `<g transform="translate(3 3)">${sun}</g>`;
  else if (code === 1 || code === 2) body = `<g transform="translate(1 0) scale(0.72)">${sun}</g>${cloud}`;
  else if (code === 45 || code === 48) {
    body = `<g stroke="#c5d0da" stroke-width="1.4" stroke-linecap="round"><path d="M4 8h14M3 11.5h16M4 15h14"/></g>`;
  } else if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    body = `${cloud}<g stroke="#78c8f8" stroke-width="1.3" stroke-linecap="round"><path d="M8 17.2v2.4M11.5 17.2v2.4M15 17.2v2.4"/></g>`;
  } else if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    body = `${cloud}<g stroke="#e8f4ff" stroke-width="1.2" stroke-linecap="round"><path d="M8 17.4v2.2M11.5 17.4v2.2M15 17.4v2.2"/></g>`;
  } else if (code >= 95) {
    body = `${cloud}<path d="M11 16.2l-1.6 2.6h2l-1.2 2.4 3.2-3.2h-2l1.4-1.8z" fill="#f8f090"/>`;
  }
  return `<svg viewBox="0 0 22 22" aria-hidden="true">${body}</svg>`;
}

export function weatherName(code: number | null, cloud: number | null): string {
  if (code == null) return "Weather offline";
  if (code === 0) return "Clear";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 95) return "Thunderstorm";
  if (code >= 71) return "Snow";
  if (code >= 51) return "Rain";
  if (cloud != null && cloud < 20) return "Clear";
  return "Cloudy";
}
