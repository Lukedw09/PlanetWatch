import {
  Illumination,
  RotationAxis,
  SearchMaxElongation,
  SearchRelativeLongitude,
  type Observer,
} from "astronomy-engine";
import {
  AU_KM,
  add,
  dot,
  galileanMoons,
  lengthOf,
  marsMoons,
  nextGrsTransit,
  norm,
  profile,
  projectSky,
  saturnMoons,
  scale,
  skyAxes,
  sub,
  vFrom,
  type MoonSample,
  type PlanetId,
  type Vec3,
} from "./ephemeris";

export const EVENT_WINDOW_MS = 7 * 86400000;
const SAMPLE_MS = 4 * 60 * 1000;

export type SignificantKind =
  | "grs"
  | "transit"
  | "shadow"
  | "occultation"
  | "eclipse"
  | "elongation"
  | "opposition"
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

function shadowHit(moon: Vec3, toSun: Vec3, radiusAu: number): Vec3 | null {
  const light = norm(scale(toSun, -1));
  const b = dot(moon, light);
  const c = dot(moon, moon) - radiusAu * radiusAu;
  const disc = b * b - c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = -b - s;
  const t2 = -b + s;
  const t = t1 > 1e-8 ? t1 : t2;
  if (t <= 0) return null;
  return add(moon, scale(light, t));
}

function moonEclipsed(moon: Vec3, toSun: Vec3, moonRadiusAu: number, planetRadiusAu: number): boolean {
  const anti = norm(scale(toSun, -1));
  const along = dot(moon, anti);
  if (along <= 0) return false;
  const perp = lengthOf(sub(moon, scale(anti, along)));
  return perp < planetRadiusAu + moonRadiusAu * 0.15;
}

function sampleMoons(id: PlanetId, date: Date): MoonSample[] {
  const p = profile(id);
  const illum = Illumination(p.body, date);
  const toEarth = scale(vFrom(illum.gc), -1);
  const toSun = scale(vFrom(illum.hc), -1);
  const north = vFrom(RotationAxis(p.body, date).north);
  if (id === "jupiter") return galileanMoons(date, north, toEarth, toSun);
  if (id === "saturn") return saturnMoons(date, north, toEarth);
  if (id === "mars") return marsMoons(date, north, toEarth);
  return [];
}

function flagsAt(id: PlanetId, date: Date): MoonFlags[] {
  const p = profile(id);
  const radiusAu = p.radiusKm / AU_KM;
  const illum = Illumination(p.body, date);
  const toEarth = scale(vFrom(illum.gc), -1);
  const toSun = scale(vFrom(illum.hc), -1);
  const north = vFrom(RotationAxis(p.body, date).north);
  const axes = skyAxes(north, toEarth);
  return sampleMoons(id, date).map((moon) => {
    const rho = Math.hypot(moon.eastAu, moon.northAu);
    const moonRadiusAu = moon.radiusKm / AU_KM;
    let shadow = moon.shadowOnDisk;
    if (id !== "jupiter") {
      const hit = shadowHit(moon.position, toSun, radiusAu);
      if (hit) {
        const sky = projectSky(hit, axes);
        shadow = Math.hypot(sky.east, sky.north) < radiusAu * 0.995 && sky.front > 0;
      } else {
        shadow = false;
      }
    }
    return {
      name: moon.name,
      transit: moon.onDisk,
      shadow,
      occultation: rho < radiusAu && moon.frontAu < 0,
      eclipse: moonEclipsed(moon.position, toSun, moonRadiusAu, radiusAu),
      eastAu: moon.eastAu,
    };
  });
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
  const steps = Math.ceil((until.getTime() - from.getTime()) / SAMPLE_MS);
  const eastSeries: { t: number; flags: MoonFlags[] }[] = [{ t: from.getTime(), flags: prev }];

  for (let i = 1; i <= steps; i++) {
    const t = new Date(Math.min(until.getTime(), from.getTime() + i * SAMPLE_MS));
    const cur = flagsAt(id, t);
    eastSeries.push({ t: t.getTime(), flags: cur });
    for (const moon of cur) {
      const before = prev.find((item) => item.name === moon.name);
      if (!before) continue;
      pushEdge(
        events,
        t,
        moon.transit && !before.transit,
        "transit",
        `${moon.name} transit begins`,
        `${moon.name} crosses the disk`,
      );
      pushEdge(
        events,
        t,
        moon.shadow && !before.shadow,
        "shadow",
        `${moon.name} shadow transit begins`,
        `${moon.name}'s shadow crosses the disk`,
      );
      pushEdge(
        events,
        t,
        moon.occultation && !before.occultation,
        "occultation",
        `${moon.name} occultation begins`,
        `${moon.name} passes behind the disk`,
      );
      pushEdge(
        events,
        t,
        moon.eclipse && !before.eclipse,
        "eclipse",
        `${moon.name} eclipse begins`,
        `${moon.name} enters the planet's shadow`,
      );
    }
    prev = cur;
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
          time,
          kind: "moon-east",
          title: `${moon.name} greatest eastern elongation`,
          detail: `${moon.name} is farthest east of the planet`,
        });
      }
      if (a.eastAu > moon.eastAu && moon.eastAu <= b.eastAu && moon.eastAu < 0) {
        events.push({
          time,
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
      const time = SearchRelativeLongitude(p.body, 0, from).date;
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
