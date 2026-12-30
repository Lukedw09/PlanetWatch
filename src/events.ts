import {
  Illumination,
  RotationAxis,
  SearchMaxElongation,
  type Observer,
} from "astronomy-engine";
import {
  galileanMoons,
  marsMoons,
  nextGrsTransit,
  profile,
  saturnMoons,
  scale,
  searchGeocentricConjunction,
  searchGeocentricOpposition,
  vFrom,
  type MoonSample,
  type PlanetId,
} from "./ephemeris";

export const EVENT_WINDOW_MS = 7 * 86400000;
const SAMPLE_MS = 8 * 60 * 1000;
const REFINE_MS = 4000;

export type SignificantKind =
  | "grs"
  | "transit"
  | "shadow"
  | "occultation"
  | "eclipse"
  | "elongation"
  | "opposition"
  | "conjunction"
  | "moon-east"
  | "moon-west";

export interface SignificantEvent {
  time: Date;
  kind: SignificantKind;
  title: string;
  detail: string;
}

interface MoonFlags {
  name: string;
  transit: boolean;
  shadow: boolean;
  occultation: boolean;
  eclipse: boolean;
  eastAu: number;
}

function moonEclipsed(moon: MoonSample, toSun: { x: number; y: number; z: number }, planetRadiusAu: number): boolean {
  const antiLen = Math.hypot(toSun.x, toSun.y, toSun.z) || 1;
  const anti = { x: -toSun.x / antiLen, y: -toSun.y / antiLen, z: -toSun.z / antiLen };
  const along = moon.position.x * anti.x + moon.position.y * anti.y + moon.position.z * anti.z;
  if (along <= 0) return false;
  const px = moon.position.x - anti.x * along;
  const py = moon.position.y - anti.y * along;
  const pz = moon.position.z - anti.z * along;
  const perp = Math.hypot(px, py, pz);
  const moonRadiusAu = moon.radiusKm / 149597870.7;
  return perp < planetRadiusAu + moonRadiusAu * 0.15;
}

function sampleMoons(id: PlanetId, date: Date): MoonSample[] {
  const p = profile(id);
  const illum = Illumination(p.body, date);
  const toEarth = scale(vFrom(illum.gc), -1);
  const toSun = scale(vFrom(illum.hc), -1);
  const north = vFrom(RotationAxis(p.body, date).north);
  if (id === "jupiter") return galileanMoons(date, north, toEarth, toSun);
  if (id === "saturn") return saturnMoons(date, north, toEarth, toSun);
  if (id === "mars") return marsMoons(date, north, toEarth, toSun);
  return [];
}

function flagsAt(id: PlanetId, date: Date): MoonFlags[] {
  const p = profile(id);
  const radiusAu = p.radiusKm / 149597870.7;
  const illum = Illumination(p.body, date);
  const toSun = scale(vFrom(illum.hc), -1);
  return sampleMoons(id, date).map((moon) => ({
    name: moon.name,
    transit: moon.onDisk,
    shadow: moon.shadowOnDisk,
    occultation: moon.occulted,
    eclipse: moonEclipsed(moon, toSun, radiusAu),
    eastAu: moon.eastAu,
  }));
}

function refineRising(
  id: PlanetId,
  name: string,
  flag: "transit" | "shadow" | "occultation" | "eclipse",
  before: Date,
  after: Date,
): Date {
  let lo = before.getTime();
  let hi = after.getTime();
  while (hi - lo > REFINE_MS) {
    const mid = new Date((lo + hi) / 2);
    const cur = flagsAt(id, mid).find((moon) => moon.name === name);
    if (cur?.[flag]) hi = mid.getTime();
    else lo = mid.getTime();
  }
  return new Date(hi);
}

function refineElongation(id: PlanetId, name: string, around: Date, east: boolean): Date {
  let lo = around.getTime() - SAMPLE_MS;
  let hi = around.getTime() + SAMPLE_MS;
  for (let i = 0; i < 24; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    const e1 = flagsAt(id, new Date(m1)).find((moon) => moon.name === name)?.eastAu ?? 0;
    const e2 = flagsAt(id, new Date(m2)).find((moon) => moon.name === name)?.eastAu ?? 0;
    const better = east ? e1 < e2 : e1 > e2;
    if (better) lo = m1;
    else hi = m2;
  }
  return new Date((lo + hi) / 2);
}

function pushEdge(
  events: SignificantEvent[],
  time: Date,
  started: boolean,
  kind: SignificantKind,
  title: string,
  detail: string,
): void {
  if (!started) return;
  events.push({ time, kind, title, detail });
}

function moonPhenomena(id: PlanetId, from: Date, until: Date): SignificantEvent[] {
  if (id !== "jupiter" && id !== "saturn" && id !== "mars") return [];
  const events: SignificantEvent[] = [];
  let prev = flagsAt(id, from);
  let prevTime = from;
  const steps = Math.ceil((until.getTime() - from.getTime()) / SAMPLE_MS);
  const eastSeries: { t: number; flags: MoonFlags[] }[] = [{ t: from.getTime(), flags: prev }];

  for (let i = 1; i <= steps; i++) {
    const t = new Date(Math.min(until.getTime(), from.getTime() + i * SAMPLE_MS));
    const cur = flagsAt(id, t);
    eastSeries.push({ t: t.getTime(), flags: cur });
    for (const moon of cur) {
      const before = prev.find((item) => item.name === moon.name);
      if (!before) continue;
      const edges: ["transit" | "shadow" | "occultation" | "eclipse", SignificantKind, string, string][] = [
        ["transit", "transit", `${moon.name} transit begins`, `${moon.name} crosses the disk`],
        ["shadow", "shadow", `${moon.name} shadow transit begins`, `${moon.name}'s shadow crosses the disk`],
        ["occultation", "occultation", `${moon.name} occultation begins`, `${moon.name} passes behind the disk`],
        ["eclipse", "eclipse", `${moon.name} eclipse begins`, `${moon.name} enters the planet's shadow`],
      ];
      for (const [flag, kind, title, detail] of edges) {
        if (moon[flag] && !before[flag]) {
          const time = refineRising(id, moon.name, flag, prevTime, t);
          pushEdge(events, time, true, kind, title, detail);
        }
      }
    }
    prev = cur;
    prevTime = t;
    if (t.getTime() >= until.getTime()) break;
  }

  for (let i = 1; i < eastSeries.length - 1; i++) {
    const prevFlags = eastSeries[i - 1]!.flags;
    const curFlags = eastSeries[i]!.flags;
    const nextFlags = eastSeries[i + 1]!.flags;
    const time = new Date(eastSeries[i]!.t);
    if (time.getTime() <= from.getTime() || time.getTime() > until.getTime()) continue;
    for (const moon of curFlags) {
      const a = prevFlags.find((item) => item.name === moon.name);
      const b = nextFlags.find((item) => item.name === moon.name);
      if (!a || !b) continue;
      if (a.eastAu < moon.eastAu && moon.eastAu >= b.eastAu && moon.eastAu > 0) {
        events.push({
          time: refineElongation(id, moon.name, time, true),
          kind: "moon-east",
          title: `${moon.name} greatest eastern elongation`,
          detail: `${moon.name} is farthest east of the planet`,
        });
      }
      if (a.eastAu > moon.eastAu && moon.eastAu <= b.eastAu && moon.eastAu < 0) {
        events.push({
          time: refineElongation(id, moon.name, time, false),
          kind: "moon-west",
          title: `${moon.name} greatest western elongation`,
          detail: `${moon.name} is farthest west of the planet`,
        });
      }
    }
  }

  return events;
}

function grsTransits(from: Date, until: Date): SignificantEvent[] {
  const events: SignificantEvent[] = [];
  let cursor = from;
  for (let i = 0; i < 24; i++) {
    const transit = nextGrsTransit(cursor);
    if (transit.getTime() > until.getTime()) break;
    if (transit.getTime() >= from.getTime() - 30_000) {
      events.push({
        time: transit,
        kind: "grs",
        title: "Great Red Spot transit",
        detail: "Central meridian crossing",
      });
    }
    cursor = new Date(transit.getTime() + 40 * 60 * 1000);
  }
  return events;
}

function apparitionEvents(id: PlanetId, from: Date, until: Date): SignificantEvent[] {
  const events: SignificantEvent[] = [];
  const p = profile(id);
  if (id === "mercury" || id === "venus") {
    try {
      const ev = SearchMaxElongation(p.body, from);
      const time = ev.time.date;
      if (time.getTime() >= from.getTime() && time.getTime() <= until.getTime()) {
        const kind = ev.visibility === "morning" ? "western" : "eastern";
        events.push({
          time,
          kind: "elongation",
          title: `Greatest ${kind} elongation`,
          detail: `${ev.elongation.toFixed(1)}° from the Sun`,
        });
      }
    } catch {
      /* Search can fail near conjunction; the rest of the list still stands. */
    }
  }
  if (p.kind === "outer") {
    try {
      const time = searchGeocentricOpposition(p.body, from);
      if (time.getTime() >= from.getTime() && time.getTime() <= until.getTime()) {
        events.push({
          time,
          kind: "opposition",
          title: "Opposition",
          detail: `${p.name} is opposite the Sun`,
        });
      }
    } catch {
      /* Same: a failed search should not hide moon or GRS events. */
    }
  }
  const conjunctions: { rel: number; title: string; detail: string }[] =
    id === "mercury" || id === "venus"
      ? [
          { rel: 0, title: "Inferior conjunction", detail: `${p.name} passes between Earth and the Sun` },
          { rel: 180, title: "Superior conjunction", detail: `${p.name} passes behind the Sun` },
        ]
      : [{ rel: 180, title: "Solar conjunction", detail: `${p.name} passes behind the Sun` }];
  for (const item of conjunctions) {
    try {
      const time = searchGeocentricConjunction(p.body, from, item.rel === 180);
      if (time.getTime() >= from.getTime() && time.getTime() <= until.getTime()) {
        events.push({
          time,
          kind: "conjunction",
          title: item.title,
          detail: item.detail,
        });
      }
    } catch {
      /* A failed conjunction search should not hide the rest of the list. */
    }
  }
  return events;
}

/** Chronological significant events from `from` through the next seven days. */
export function listSignificantEvents(id: PlanetId, from: Date, observer: Observer): SignificantEvent[] {
  void observer;
  const until = new Date(from.getTime() + EVENT_WINDOW_MS);
  const events = [
    ...(id === "jupiter" ? grsTransits(from, until) : []),
    ...moonPhenomena(id, from, until),
    ...apparitionEvents(id, from, until),
  ];
  events.sort((a, b) => a.time.getTime() - b.time.getTime() || a.title.localeCompare(b.title));
  return events;
}
