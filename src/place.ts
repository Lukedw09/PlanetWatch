import { DEFAULT_LOCATION, timezoneFor, type Location } from "./ephemeris";

/** Same key the controls have always used. The place never leaves this device. */
export const PLACE_STORAGE_KEY = "planetwatch.location";

/**
 * Cities offered under the search box, and the offline fallback.
 * Los Angeles is first so the default is one tap away.
 */
export const PRESET_PLACES: readonly Location[] = [
  { ...DEFAULT_LOCATION, timezone: "America/Los_Angeles" },
  { name: "New York", lat: 40.7128, lon: -74.006, elevation: 10, timezone: "America/New_York" },
  { name: "London", lat: 51.5072, lon: -0.1276, elevation: 11, timezone: "Europe/London" },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503, elevation: 40, timezone: "Asia/Tokyo" },
  { name: "Sydney", lat: -33.8688, lon: 151.2093, elevation: 40, timezone: "Australia/Sydney" },
  { name: "Luxor", lat: 25.6872, lon: 32.6396, elevation: 76, timezone: "Africa/Cairo" },
];

export interface GeocodeHit {
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
}

export interface PlaceChoice {
  label: string;
  location: Location;
}

export type GeocodeFetch = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

const GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search";

function clampHeight(meters: number): number {
  if (!Number.isFinite(meters)) return 0;
  return Math.max(-500, Math.min(9000, meters));
}

/** Keep a zone only when `Intl` will actually format with it. */
export function canonicalTimeZone(zone: string | null | undefined): string | null {
  if (typeof zone !== "string") return null;
  const name = zone.trim();
  if (!name || name.length > 80) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name }).format(0);
    return name;
  } catch {
    return null;
  }
}

export function formatLatLon(lat: number, lon: number): string {
  const ns = lat >= 0 ? "N" : "S";
  const ew = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(3)}°${ns}  ${Math.abs(lon).toFixed(3)}°${ew}`;
}

/** `33.87 S` or `-118.24`. `limit` is 90 for latitude and 180 for longitude. */
export function parseDegrees(text: string, limit: number): number | null {
  const match = text
    .trim()
    .replace(/[−–]/g, "-")
    .match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:\s*°)?(?:\s*([nsew]))?$/i);
  if (!match) return null;
  let value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const hemi = match[2]?.toLowerCase();
  if (hemi === "s" || hemi === "w") value = -Math.abs(value);
  if (hemi === "n" || hemi === "e") value = Math.abs(value);
  if (value < -limit || value > limit) return null;
  return value;
}

/** Finite numbers, including numeric strings left by older saves. */
export function coordNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/** A place the observer can actually stand on. Invalid coordinates are rejected. */
export function selectLocation(choice: Location): Location | null {
  if (!Number.isFinite(choice.lat) || !Number.isFinite(choice.lon)) return null;
  if (choice.lat < -90 || choice.lat > 90 || choice.lon < -180 || choice.lon > 180) return null;
  const elevation = Number.isFinite(choice.elevation) ? choice.elevation : 0;
  const next: Location = {
    name: choice.name.trim().slice(0, 80) || "Your location",
    lat: choice.lat,
    lon: choice.lon,
    elevation: clampHeight(elevation),
  };
  const zone = canonicalTimeZone(choice.timezone);
  if (zone) next.timezone = zone;
  return next;
}

/** `35.68, 139.65` or `33.87 S, 151.21 E`. No time zone until a city or the forecast supplies one. */
export function locationFromCoordinateText(text: string): Location | null {
  const raw = text.trim().replace(/[−–]/g, "-");
  if (!raw) return null;
  let latText: string | null = null;
  let lonText: string | null = null;
  if (raw.includes(",")) {
    const parts = raw.split(",");
    if (parts.length !== 2) return null;
    latText = parts[0] ?? null;
    lonText = parts[1] ?? null;
  } else {
    const match = raw.match(
      /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*°?\s*[ns]?)\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)\s*°?\s*[ew]?)$/i,
    );
    if (!match) return null;
    latText = match[1] ?? null;
    lonText = match[2] ?? null;
  }
  if (!latText || !lonText) return null;
  const lat = parseDegrees(latText, 90);
  const lon = parseDegrees(lonText, 180);
  if (lat == null || lon == null) return null;
  return selectLocation({ name: formatLatLon(lat, lon), lat, lon, elevation: 0 });
}

/** Short menu label. A repeated city name keeps the region so the choices stay distinct. */
export function geocodeChoiceLabel(hit: GeocodeHit, hits: GeocodeHit[] = [hit]): string {
  const twins = hits.filter((other) => other.name === hit.name && other.country === hit.country);
  if (twins.length > 1 && hit.admin1 && hit.admin1 !== hit.name) {
    return hit.country ? `${hit.name}, ${hit.admin1}, ${hit.country}` : `${hit.name}, ${hit.admin1}`;
  }
  if (hit.country && hit.country !== hit.name) return `${hit.name}, ${hit.country}`;
  return hit.name;
}

export function placeFromGeocode(hit: GeocodeHit, hits: GeocodeHit[] = [hit]): Location | null {
  return selectLocation({
    name: geocodeChoiceLabel(hit, hits),
    lat: hit.latitude,
    lon: hit.longitude,
    elevation: hit.elevation ?? 0,
    timezone: hit.timezone,
  });
}

export function choicesFromHits(hits: GeocodeHit[]): PlaceChoice[] {
  const choices: PlaceChoice[] = [];
  for (const hit of hits) {
    const location = placeFromGeocode(hit, hits);
    if (!location) continue;
    choices.push({ label: location.name, location });
  }
  return choices;
}

export function parseGeocodeResponse(body: unknown): GeocodeHit[] {
  if (!body || typeof body !== "object") return [];
  const results = (body as { results?: unknown }).results;
  if (!Array.isArray(results)) return [];
  const hits: GeocodeHit[] = [];
  for (const row of results) {
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    if (typeof item.name !== "string" || item.name.trim() === "") continue;
    if (typeof item.latitude !== "number" || typeof item.longitude !== "number") continue;
    if (item.latitude < -90 || item.latitude > 90 || item.longitude < -180 || item.longitude > 180) continue;
    const hit: GeocodeHit = {
      name: item.name.trim(),
      latitude: item.latitude,
      longitude: item.longitude,
    };
    if (typeof item.country === "string" && item.country.trim()) hit.country = item.country.trim();
    if (typeof item.admin1 === "string" && item.admin1.trim()) hit.admin1 = item.admin1.trim();
    if (typeof item.elevation === "number") hit.elevation = item.elevation;
    if (typeof item.timezone === "string" && item.timezone.trim()) hit.timezone = item.timezone.trim();
    hits.push(hit);
    if (hits.length >= 6) break;
  }
  return hits;
}

/** City search. Throws when the network or the service is unavailable. */
export async function searchCities(
  query: string,
  fetchImpl: GeocodeFetch = fetch,
  signal?: AbortSignal,
): Promise<GeocodeHit[]> {
  const name = query.trim();
  if (name.length < 2) return [];
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(name)}&count=6&language=en&format=json`;
  const response = await fetchImpl(url, signal ? { signal } : undefined);
  if (!response.ok) throw new Error(`Geocoding failed (${response.status})`);
  return parseGeocodeResponse(await response.json());
}

export function matchingPresets(query: string): Location[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  return PRESET_PLACES.filter((place) => place.name.toLowerCase().includes(q));
}

export function presetChoices(query: string): PlaceChoice[] {
  const choices: PlaceChoice[] = [];
  for (const preset of matchingPresets(query)) {
    const location = selectLocation(preset);
    if (!location) continue;
    choices.push({ label: location.name, location });
  }
  return choices;
}

export function readStoredLocation(storage: Pick<Storage, "getItem"> | null): Location {
  if (!storage) return { ...DEFAULT_LOCATION };
  try {
    const raw = storage.getItem(PLACE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCATION };
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_LOCATION };
    const row = parsed as Record<string, unknown>;
    const lat = coordNumber(row.lat);
    const lon = coordNumber(row.lon);
    if (lat == null || lon == null) return { ...DEFAULT_LOCATION };
    const drafted: Location = {
      name: typeof row.name === "string" && row.name.trim() ? row.name : "Your location",
      lat,
      lon,
      elevation: coordNumber(row.elevation) ?? 0,
    };
    if (typeof row.timezone === "string") drafted.timezone = row.timezone;
    return selectLocation(drafted) ?? { ...DEFAULT_LOCATION };
  } catch {
    return { ...DEFAULT_LOCATION };
  }
}

export function writeStoredLocation(storage: Pick<Storage, "setItem">, location: Location): boolean {
  try {
    const saved: Location = {
      name: location.name,
      lat: location.lat,
      lon: location.lon,
      elevation: location.elevation,
    };
    if (location.timezone) saved.timezone = location.timezone;
    storage.setItem(PLACE_STORAGE_KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}

function isDefaultLosAngeles(location: Location): boolean {
  return (
    location.name === DEFAULT_LOCATION.name &&
    Math.abs(location.lat - DEFAULT_LOCATION.lat) < 1e-3 &&
    Math.abs(location.lon - DEFAULT_LOCATION.lon) < 1e-3
  );
}

/**
 * Zone used for rise, transit, set, and best hour.
 * A picked IANA zone wins, then the forecast, then Los Angeles, then a longitude estimate.
 */
export function observerZone(location: Location, weatherZone?: string | null): string {
  const picked = canonicalTimeZone(location.timezone);
  if (picked) return picked;
  const weather = canonicalTimeZone(weatherZone);
  if (weather) return weather;
  if (isDefaultLosAngeles(location)) return "America/Los_Angeles";
  return timezoneFor(location.lon);
}
