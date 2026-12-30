import { leaderLine, placeExplainCard } from "./callout";
import { seeingSentence, highlightRows } from "./copy";
import { drawDial, drawMoonBar, drawOrbit, orbitDiagramLayout, poleAngle, saturnCenter, updateDistance } from "./diagrams";
import {
  earthSeasonCaption,
  earthSnapshot,
  earthTapKind,
  earthWiggle,
  earthCompassCameraDirection,
  earthViewUp,
  formatApsisCountdown,
  formatDayLength,
  formatSubsolarLat,
  hitEarthDot,
  isEarthSnapshot,
  showsViewPill,
  type EarthTapMemory,
} from "./earth";
import {
  DEFAULT_LOCATION,
  PLANETS,
  bestPlanetTonight,
  compass,
  formatAlt,
  formatLightTime,
  formatMag,
  formatWhen,
  isPlanetId,
  lightTimeSeconds,
  makeObserver,
  planetSnapshot,
  quickLook,
  type Location,
  type PlanetId,
  type PlanetSnapshot,
  type SeeLevel,
  type ViewId,
} from "./ephemeris";
import { listSignificantEvents } from "./events";
import { popupCopy } from "./explain";
import { drawPlanetIcon, setLiveFavicon } from "./icons";
import { leftColumnLayout, type Box } from "./layout";
import { mountLocationPicker } from "./location-picker";
import {
  flipRollDeg,
  formatRollDeg,
  isViewPreset,
  readStoredViewAdjust,
  VIEW_STORAGE_KEY,
  viewAdjustLabel,
  screenPoleAngle,
  viewCameraUp,
  resetViewAdjust,
  viewFromPreset,
  viewPill,
  wrapRollDeg,
  writeStoredViewAdjust,
  zenithDirection,
  type ViewAdjust,
  type ViewPreset,
} from "./orient";
import { observerZone, readStoredLocation, selectLocation, writeStoredLocation } from "./place";
import { clampPlayOffset, deviceTimeZone, formatScrubStatus, scrubHoursFor } from "./playback";
import { PlanetStage } from "./scene";
import { mountSkyFinder } from "./skyFinderView";
import { fetchWeather, formatTemps, weatherName, weatherSvg, type Weather } from "./weather";

function deviceStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

const initialLocation = readStoredLocation(deviceStorage());
const initialView = loadStoredView();
const state = {
  planet: "jupiter" as ViewId,
  offsetMs: 0,
  playing: false,
  reverse: false,
  rate: 86400,
  see: "eye" as SeeLevel,
  location: initialLocation,
  view: initialView,
  picked: false,
  weather: null as Weather | null,
  zone: observerZone(initialLocation, null),
};

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel)!;
const canvas = document.querySelector<HTMLCanvasElement>("#planet");
let stage: PlanetStage | null = null;
let stageFailed = false;
let wired = false;
let detail: PlanetSnapshot | null = null;
let lastDetail = 0;
let lastStamp = performance.now();
let weatherAbort: AbortController | null = null;
let weatherEpoch = 0;
let frameFailures = 0;
let skyFinder: { tick: (snap: PlanetSnapshot) => void; close: () => void } | null = null;
let earthTap: EarthTapMemory | null = null;
let earthWiggleStart = -1;
let lastOrbitSnap: PlanetSnapshot | null = null;

function reducedMotion(): boolean {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function currentSnapshot(opts: { events?: boolean; night?: boolean } = {}): PlanetSnapshot {
  if (state.planet === "earth") return earthSnapshot(simDate(), observer(), state.location, { night: opts.night });
  return planetSnapshot(state.planet, simDate(), observer(), opts);
}

function currentWiggle() {
  if (earthWiggleStart < 0) return earthWiggle(-1, true);
  return earthWiggle(performance.now() - earthWiggleStart, reducedMotion());
}

function setSkyFinderVisible(visible: boolean): void {
  const nav = document.querySelector<HTMLElement>(".sky-find-nav");
  if (nav) nav.hidden = !visible;
  if (!visible) skyFinder?.close();
}

function setStatus(text: string | null): void {
  const status = document.querySelector<HTMLElement>("#status");
  if (!status) return;
  if (text == null) {
    status.hidden = true;
    return;
  }
  status.hidden = false;
  status.textContent = text;
}

/** Create the WebGL stage on demand so a missing context cannot kill module startup. */
function getStage(): PlanetStage | null {
  if (stage || stageFailed) return stage;
  if (!canvas) {
    stageFailed = true;
    return null;
  }
  try {
    stage = new PlanetStage(canvas);
  } catch (err) {
    console.error(err);
    stageFailed = true;
    stage = null;
  }
  return stage;
}

function simDate(): Date {
  return new Date(Date.now() + state.offsetMs);
}

function observer() {
  try {
    return makeObserver(state.location);
  } catch (err) {
    console.error(err);
    state.location = { ...DEFAULT_LOCATION };
    state.zone = observerZone(state.location, null);
    return makeObserver(state.location);
  }
}

function layoutMode(): "desktop" | "mobile" {
  return window.innerWidth <= 860 ? "mobile" : "desktop";
}

function clampOffset(): void {
  state.offsetMs = clampPlayOffset(state.offsetMs);
}

let writingScrub = false;

function syncChrome(): void {
  const scrub = $<HTMLInputElement>("#scrub");
  writingScrub = true;
  scrub.value = String(Math.round(scrubHoursFor(state.offsetMs)));
  writingScrub = false;
  const live = $("#live-flag");
  const on = !state.playing && Math.abs(state.offsetMs) < 2000;
  live.classList.toggle("on", on);
  live.classList.toggle("ff", state.playing);
  live.textContent = on ? "Live" : state.playing ? (state.reverse ? "Reverse" : "Play") : "Set";
  const includeZone = window.innerWidth > 429;
  $("#offset-label").textContent = formatScrubStatus(
    state.offsetMs,
    simDate(),
    new Date(),
    deviceTimeZone(),
    includeZone,
  );
  $<HTMLButtonElement>("#play").setAttribute("aria-pressed", String(state.playing));
  $<HTMLButtonElement>("#reverse").setAttribute("aria-pressed", String(state.reverse));
  $("#loc-label").textContent = state.location.name;
  syncViewChrome();
}

function persistView(): void {
  const box = deviceStorage();
  if (box) writeStoredViewAdjust(box, state.view);
}

function loadStoredView(): ViewAdjust {
  const box = deviceStorage();
  const view = readStoredViewAdjust(box);
  if (!box) return view;
  try {
    const raw = box.getItem(VIEW_STORAGE_KEY);
    if (raw != null && raw !== "" && raw !== JSON.stringify(view)) writeStoredViewAdjust(box, view);
  } catch {
    /* Keep the migrated in-memory view if rewriting storage fails. */
  }
  return view;
}

function syncViewChrome(): void {
  const btn = document.querySelector<HTMLButtonElement>("#view-btn");
  if (btn) {
    btn.textContent = viewPill();
    const orientation = viewAdjustLabel(state.view);
    btn.setAttribute("aria-label", orientation);
    btn.title = orientation;
  }
  document.querySelectorAll<HTMLButtonElement>("#view-menu [data-view]").forEach((item) => {
    item.setAttribute("aria-checked", String(item.dataset.view === state.view.preset));
  });
  const roll = wrapRollDeg(state.view.rollDeg);
  const slider = document.querySelector<HTMLInputElement>("#view-roll");
  if (slider && slider.value !== String(roll)) slider.value = String(roll);
  slider?.setAttribute("aria-valuenow", String(roll));
  const readout = document.querySelector<HTMLElement>("#view-roll-readout");
  if (readout) readout.textContent = formatRollDeg(roll);
  const reset = document.querySelector<HTMLButtonElement>("#view-roll-reset");
  if (reset) reset.disabled = roll === 0 && !state.view.mirror;
  document.querySelector<HTMLButtonElement>("#view-mirror")?.setAttribute("aria-pressed", String(state.view.mirror));
}

function openViewMenu(): void {
  const menu = document.querySelector<HTMLElement>("#view-menu");
  const btn = document.querySelector<HTMLButtonElement>("#view-btn");
  if (menu) menu.hidden = false;
  btn?.setAttribute("aria-expanded", "true");
}

function closeViewMenu(): void {
  const menu = document.querySelector<HTMLElement>("#view-menu");
  const btn = document.querySelector<HTMLButtonElement>("#view-btn");
  if (menu) menu.hidden = true;
  btn?.setAttribute("aria-expanded", "false");
}

function eventsLayer(): HTMLElement | null {
  return document.querySelector<HTMLElement>("#events-layer");
}

function eventsAreOpen(): boolean {
  const layer = eventsLayer();
  return !!layer && !layer.hidden;
}

function paintSignificantEvents(): void {
  const list = document.querySelector<HTMLOListElement>("#events-list");
  const empty = document.querySelector<HTMLElement>("#events-empty");
  const range = document.querySelector<HTMLElement>("#events-range");
  if (!list || !empty || !range) return;
  const from = simDate();
  const start = formatWhen(from, state.zone);
  range.textContent = `${detail?.name ?? "Planet"} · next 7 days from ${start?.local ?? "now"} · ${state.location.name}`;
  const events = isPlanetId(state.planet) ? listSignificantEvents(state.planet, from, observer()) : [];
  list.replaceChildren();
  for (const event of events) {
    const when = formatWhen(event.time, state.zone);
    const item = document.createElement("li");
    item.innerHTML = `<span class="when">${esc(when?.local ?? "—")}</span><span class="ut">${esc(when?.ut ?? "")}</span><span class="what">${esc(event.title)}</span><span class="detail">${esc(event.detail)}</span>`;
    list.append(item);
  }
  empty.hidden = events.length > 0;
  list.hidden = events.length === 0;
}

function openSignificantEvents(): void {
  const layer = eventsLayer();
  if (!layer) return;
  document.querySelector<HTMLDialogElement>("#explain")?.close();
  paintSignificantEvents();
  layer.hidden = false;
  document.querySelector<HTMLButtonElement>("#events-open")?.setAttribute("aria-expanded", "true");
  document.querySelector<HTMLButtonElement>("#events-close")?.focus();
}

function closeSignificantEvents(restoreFocus = true): void {
  const layer = eventsLayer();
  if (!layer || layer.hidden) return;
  layer.hidden = true;
  const btn = document.querySelector<HTMLButtonElement>("#events-open");
  btn?.setAttribute("aria-expanded", "false");
  if (restoreFocus) btn?.focus();
}

function setView(next: ViewAdjust, closeMenu = false): void {
  state.view = {
    preset: next.preset,
    rollDeg: wrapRollDeg(next.rollDeg),
    mirror: next.mirror,
  };
  persistView();
  syncViewChrome();
  if (closeMenu) closeViewMenu();
}

function setViewPreset(preset: ViewPreset): void {
  setView(viewFromPreset(preset), true);
}

function setViewRoll(rollDeg: number): void {
  setView({ ...state.view, rollDeg });
}

function setViewMirror(mirror: boolean): void {
  setView({ ...state.view, mirror });
}

function liveCompassView(snap: PlanetSnapshot): { up: { x: number; y: number; z: number }; mirror: boolean } {
  if (isEarthSnapshot(snap)) {
    return {
      up: earthViewUp(earthCompassCameraDirection(snap.date, snap.toSun), snap.earth.eclipticNorth),
      mirror: false,
    };
  }
  const zenith = zenithDirection(snap.date, observer());
  return {
    up: viewCameraUp(state.view, snap.toEarth, zenith, snap.north),
    mirror: state.view.mirror,
  };
}

function syncEarthChrome(snap: PlanetSnapshot): void {
  const wrap = document.querySelector<HTMLElement>(".view-wrap");
  const show = showsViewPill(snap.id);
  if (wrap) wrap.hidden = !show;
  if (!show) closeViewMenu();
  if (canvas) {
    canvas.setAttribute(
      "aria-label",
      snap.id === "earth"
        ? "Earth centered on your location, with the day-night terminator and your location pin"
        : "The selected planet as it looks from Earth right now",
    );
  }
}

function paintEarthSeason(snap: PlanetSnapshot): void {
  const line = document.querySelector<HTMLElement>("#earth-season");
  if (!line) return;
  if (!isEarthSnapshot(snap)) {
    line.hidden = true;
    line.textContent = "";
    return;
  }
  line.hidden = false;
  setText(line, earthSeasonCaption(snap.date, snap.earth.observerLatDeg));
}

function buildMenu(): void {
  const list = $("#planet-list");
  list.innerHTML = PLANETS.map(
    (p) => `<li>
      <button type="button" class="planet-row" data-planet="${p.id}">
        <span class="planet-id">
          <canvas class="planet-icon" width="72" height="72" aria-hidden="true"></canvas>
          <span class="planet-name">${p.name}</span>
        </span>
        <span class="vis-box">
          <span class="vis-top">
            <span class="wx"></span>
            <span class="wx-temp"><span class="f">…</span><span class="c"></span></span>
          </span>
          <span class="vis-bot">
            <span class="vis-alt">—</span>
            <span class="vis-mode">—</span>
          </span>
        </span>
      </button>
    </li>`,
  ).join("");
  list.querySelectorAll<HTMLButtonElement>(".planet-row").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.planet as PlanetId;
      state.planet = id;
      state.picked = true;
      earthTap = null;
      closeMenu();
      refreshDetail(true);
    });
  });
}

function paintMenu(): void {
  const obs = observer();
  const when = simDate();
  const temps = state.weather ? formatTemps(state.weather) : { f: "…", c: "" };
  const code = state.weather?.ok ? state.weather.code : state.weather ? null : null;
  const cloud = state.weather?.ok ? state.weather.cloud : null;
  const svg = weatherSvg(state.weather === null ? null : code);
  const wxTitle = weatherName(code, cloud) + (cloud != null ? `, ${Math.round(cloud)}% cloud` : "");
  $("#menu-place").textContent = state.location.name;
  for (const planet of PLANETS) {
    const btn = document.querySelector<HTMLButtonElement>(`.planet-row[data-planet="${planet.id}"]`);
    if (!btn) continue;
    const look = quickLook(planet.id, when, obs);
    btn.setAttribute("aria-current", look.id === state.planet ? "true" : "false");
    btn.setAttribute("aria-label", `${look.name}, ${formatAlt(look.altitudeDeg)}, ${look.label}`);
    const alt = btn.querySelector(".vis-alt");
    const mode = btn.querySelector(".vis-mode");
    const f = btn.querySelector(".f");
    const c = btn.querySelector(".c");
    const wx = btn.querySelector(".wx");
    if (alt) alt.textContent = formatAlt(look.altitudeDeg);
    if (mode) mode.textContent = look.label;
    if (f) f.textContent = temps.f;
    if (c) c.textContent = temps.c;
    if (wx) {
      wx.innerHTML = svg;
      wx.setAttribute("title", wxTitle);
    }
    const icon = btn.querySelector("canvas");
    const ctx = icon?.getContext("2d");
    if (icon && ctx) drawPlanetIcon(ctx, icon.width, look);
  }
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    if (ch === "&") return "&amp;";
    if (ch === "<") return "&lt;";
    if (ch === ">") return "&gt;";
    if (ch === '"') return "&quot;";
    return "&#39;";
  });
}

function row(id: string, k: string): string {
  return `<div class="row"><div class="k">${esc(k)}</div><button type="button" class="v" data-id="${id}" data-value=""><span class="num" data-live="${id}"></span><span class="ut" data-live="${id}-sub"></span></button></div>`;
}

function setText(el: Element | null, text: string): void {
  if (!el || el.textContent === text) return;
  el.textContent = text;
}

/** Write one readout value in place. Skips the write when the glyphs have not changed. */
function setLive(id: string, value: string, sub?: string): void {
  document.querySelectorAll<HTMLElement>(`#readout [data-live="${id}"]`).forEach((node) => setText(node, value));
  const button = document.querySelector<HTMLButtonElement>(`#readout button[data-id="${id}"]`);
  if (button && button.dataset.value !== value) button.dataset.value = value;
  if (sub !== undefined) {
    document.querySelectorAll<HTMLElement>(`#readout [data-live="${id}-sub"]`).forEach((node) => setText(node, sub));
  }
  const dialog = document.querySelector<HTMLDialogElement>("#explain");
  if (explainId === id && dialog?.open) setText($("#explain-title"), value);
}

function poleText(snap: PlanetSnapshot): string {
  const pa = ((poleAngle(snap.north, snap.toEarth) * 180) / Math.PI + 360) % 360;
  const sub = snap.subLatDeg;
  return `${pa.toFixed(0)}° · sub-Earth ${sub >= 0 ? "+" : ""}${sub.toFixed(1)}°`;
}

function cloudText(): string {
  if (state.weather?.ok) {
    return `${Math.round(state.weather.cloud)}% cloud cover · ${weatherName(state.weather.code, state.weather.cloud)}`;
  }
  if (state.weather) return "Cloud cover unavailable";
  return "Checking the sky…";
}

let readoutKey = "";

function mountReadout(snap: PlanetSnapshot): void {
  const key = `${snap.id}:${highlightRows(snap, state.zone).map((h) => h.id).join(",")}`;
  if (key === readoutKey && $("#readout [data-live='visibility']")) return;
  readoutKey = key;
  const open = explainId;
  const highlights = highlightRows(snap, state.zone).map((h) => row(h.id, h.k)).join("");
  const eventsPill =
    snap.id === "earth"
      ? ""
      : `<button type="button" class="events-pill" id="events-open" aria-haspopup="dialog" aria-expanded="false" aria-controls="events-panel">Significant Events</button>`;
  const stats =
    snap.id === "earth"
      ? `
    ${row("sundistance", "Sun distance")}
    ${row("rise", "Sunrise")}
    ${row("transit", "Solar noon")}
    ${row("set", "Sunset")}
    ${row("daylength", "Day length")}
    ${row("solaralt", "Solar altitude")}
    ${row("axial", "Axial tilt")}
  `
      : `
    ${row("altitude", "Altitude")}
    ${row("azimuth", "Azimuth")}
    ${row("rise", "Rise")}
    ${row("transit", "Highest")}
    ${row("set", "Set")}
    ${row("best", "Best hour")}
    ${row("magnitude", "Magnitude")}
    ${row("diameter", "Angular diameter")}
    ${row("illumination", "Illumination")}
    ${row("pole", "Pole tilt")}
    ${row("distance", "Distance")}
    ${row("lighttime", "Light time")}
    ${row("elongation", "Elongation")}
    ${highlights}
  `;
  $("#readout").innerHTML = `
    <h2>${esc(snap.name)}</h2>
    <div class="row"><div class="k">Visibility</div><div class="vis-line"><button type="button" class="v" data-id="visibility" data-value=""><span class="badge" data-live="visibility"></span></button>${eventsPill}</div></div>
    <p class="cloud-line" data-live="cloud"></p>
    <div class="k">What you'll see</div>
    <div class="see-toggle" role="group" aria-label="What you'll see">
      <button type="button" data-see="eye" aria-pressed="${state.see === "eye"}">Naked eye</button>
      <button type="button" data-see="bino" aria-pressed="${state.see === "bino"}">Binoculars</button>
      <button type="button" data-see="scope" aria-pressed="${state.see === "scope"}">Telescope</button>
    </div>
    <p class="see-text" data-live="seeing"></p>
    ${stats}
  `;
  if (!open) return;
  const again = document.querySelector<HTMLButtonElement>(`#readout button[data-id="${open}"]`);
  if (again) explainAnchor = again;
  else $<HTMLDialogElement>("#explain").close();
}

/** Numbers that move with the clock. Touches text nodes only. */
function paintFast(snap: PlanetSnapshot): void {
  if (!$("#readout [data-live='visibility']")) return;
  setLive("visibility", snap.badge);
  setLive("seeing", seeingSentence(state.see, snap, state.zone));
  if (isEarthSnapshot(snap)) {
    const million = snap.earth.sunDistanceKm / 1e6;
    setLive("sundistance", `${snap.earth.sunDistanceAu.toFixed(3)} AU`, `${million.toFixed(1)} million km`);
    setLive("daylength", formatDayLength(snap.earth.dayLengthHours));
    setLive("solaralt", formatAlt(snap.earth.solarAltitudeDeg));
    setLive("axial", `${snap.earth.axialTiltDeg.toFixed(1)}°`, formatSubsolarLat(snap.earth.subsolar.latDeg));
    return;
  }
  setLive("altitude", formatAlt(snap.altitudeDeg));
  setLive("azimuth", `${Math.round(snap.azimuthDeg)}° ${compass(snap.azimuthDeg)}`);
  setLive("magnitude", formatMag(snap.magnitude));
  setLive("diameter", `${snap.angularDiameterArcsec.toFixed(1)}″`);
  setLive("illumination", `${Math.round(snap.illuminationPct)}%`);
  setLive("pole", poleText(snap));
  const million = snap.distanceKm / 1e6;
  setLive(
    "distance",
    `${snap.distanceAu.toFixed(2)} AU`,
    `${million >= 100 ? million.toFixed(0) : million.toFixed(1)} million km`,
  );
  setLive("lighttime", formatLightTime(lightTimeSeconds(snap.distanceKm)));
  const sky = snap.visibility === "morning" || snap.visibility === "evening" ? `${snap.visibility} sky` : "";
  setLive("elongation", `${Math.round(snap.elongationDeg)}°`, sky);
}

/** Rise, transit, and event searches. The nodes already exist. */
function paintSlow(snap: PlanetSnapshot): void {
  if (!$("#readout [data-live='rise']")) return;
  const rows = snap.id === "earth"
    ? ([
        ["rise", snap.rise],
        ["transit", snap.transit],
        ["set", snap.set],
      ] as const)
    : ([
        ["rise", snap.rise],
        ["transit", snap.transit],
        ["set", snap.set],
        ["best", snap.best],
      ] as const);
  for (const [id, date] of rows) {
    const formatted = formatWhen(date, state.zone);
    setLive(id, formatted ? formatted.local : "—", formatted ? formatted.ut : "");
  }
  for (const row of highlightRows(snap, state.zone)) setLive(row.id, row.v, row.sub ?? "");
  setText(document.querySelector("#readout [data-live='cloud']"), cloudText());
}

function paintLabels(): void {
  const host = document.querySelector("#labels");
  if (!host) return;
  const labels = getStage()?.labels ?? [];
  host.innerHTML = labels
    .map((label) => `<span class="label moon" style="left:${label.x}px;top:${label.y}px">${esc(label.name)}</span>`)
    .join("");
}

function hasEvent(snap: PlanetSnapshot): boolean {
  if (isEarthSnapshot(snap)) return snap.earth.nextApsis != null;
  return snap.daysToOpposition != null || (snap.daysToMaxElongation != null && snap.maxElongationKind != null);
}

function eventCopy(snap: PlanetSnapshot): { title: string; sub: string } | null {
  if (isEarthSnapshot(snap) && snap.earth.nextApsis) {
    const apsis = snap.earth.nextApsis;
    return {
      title: formatApsisCountdown(apsis),
      sub: apsis.kind === "perihelion" ? "closest to the Sun" : "farthest from the Sun",
    };
  }
  if (snap.daysToOpposition != null) {
    return { title: `Opposition in ${Math.round(snap.daysToOpposition)} days`, sub: "closest & brightest" };
  }
  if (snap.daysToMaxElongation != null && snap.maxElongationKind) {
    return {
      title: `Greatest ${snap.maxElongationKind} elongation in ${Math.round(snap.daysToMaxElongation)} days`,
      sub: "widest angle from the Sun",
    };
  }
  return null;
}

const placed = new Set<HTMLElement>();

function place(el: HTMLElement, box: Box, origin: Box): void {
  el.style.position = "absolute";
  el.style.left = `${box.x - origin.x}px`;
  el.style.top = `${box.y - origin.y}px`;
  el.style.width = `${box.w}px`;
  el.style.height = `${box.h}px`;
  el.style.right = "auto";
  el.style.bottom = "auto";
  el.style.transform = "none";
  el.style.margin = "0";
  el.style.display = box.h > 0 && box.w > 0 ? "" : "none";
  placed.add(el);
}

function clearPlaces(): void {
  for (const el of placed) {
    el.style.position = "";
    el.style.left = "";
    el.style.top = "";
    el.style.width = "";
    el.style.height = "";
    el.style.right = "";
    el.style.bottom = "";
    el.style.transform = "";
    el.style.margin = "";
    el.style.display = "";
  }
  const col = $<HTMLElement>("#left-col");
  col.style.left = "";
  col.style.top = "";
  col.style.width = "";
  col.style.height = "";
}

let layoutKey = "";

function applyLayout(snap: PlanetSnapshot): void {
  const mobile = layoutMode() === "mobile";
  document.body.dataset.moons = snap.moons.length > 0 ? "true" : "false";
  const compass = liveCompassView(snap);
  const ringKey =
    snap.id === "saturn"
      ? `${Math.round(snap.subLatDeg)}:${Math.round((screenPoleAngle(snap.north, snap.toEarth, compass.up) * 180) / Math.PI)}:${state.view.rollDeg}:${state.view.mirror ? 1 : 0}:${state.view.preset}`
      : "";
  const key = `${window.innerWidth}x${window.innerHeight}:${mobile}:${snap.moons.length > 0}:${hasEvent(snap)}:${ringKey}`;
  if (key === layoutKey) return;
  layoutKey = key;
  if (mobile) {
    clearPlaces();
    return;
  }
  const plan = leftColumnLayout(window.innerWidth, window.innerHeight, {
    hasEvent: hasEvent(snap),
    hasMoons: snap.moons.length > 0,
  });
  const col = $<HTMLElement>("#left-col");
  col.style.left = `${plan.column.x}px`;
  col.style.top = `${plan.column.y}px`;
  col.style.width = `${plan.column.w}px`;
  col.style.height = `${plan.column.h}px`;
  place($("#orbit"), plan.orbit, plan.column);
  place($("#distance"), plan.distance, plan.column);
  place($("#event"), plan.event, plan.column);
  place($("#moons-canvas"), plan.moons, plan.column);
  const above = Math.max(plan.moons.y + plan.moons.h, plan.event.y + plan.event.h, plan.distance.y + plan.distance.h) + 4;
  const dial =
    snap.id === "saturn"
      ? saturnCenter(
          plan.dial,
          { left: 8, top: above, right: plan.controls.x - 8, bottom: window.innerHeight - 8 },
          snap.subLatDeg,
          screenPoleAngle(snap.north, snap.toEarth, compass.up),
        ).box
      : plan.dial;
  place($("#dial"), dial, plan.column);
}

function paintLive(snap: PlanetSnapshot): void {
  applyLayout(snap);
  const mobile = layoutMode() === "mobile";
  updateDistance(snap);
  const orbit = $<HTMLCanvasElement>("#orbit-canvas");
  const dial = $<HTMLCanvasElement>("#dial-2d");
  const moons = $<HTMLCanvasElement>("#moons-canvas");
  lastOrbitSnap = snap;
  if (orbit.clientWidth > 0) drawOrbit(orbit, snap, state.location, { caption: mobile, earthWiggle: currentWiggle() });
  if (dial.clientWidth > 0) drawDial(dial, snap, "compass", liveCompassView(snap));
  if (moons.clientWidth > 0 && snap.moons.length > 0) drawMoonBar(moons, snap, liveCompassView(snap));
  const copy = eventCopy(snap);
  const title = $<HTMLElement>("#event-title");
  const sub = $<HTMLElement>("#event-sub");
  setText(title, copy ? copy.title : "");
  setText(sub, copy ? copy.sub : "");
}

let lastSlowDay = "";

function simDayKey(date: Date): string {
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

function refreshDetail(force = false): void {
  const now = performance.now();
  const day = simDayKey(simDate());
  const dayChanged = day !== lastSlowDay;
  if (!force && detail) {
    if (!dayChanged && (state.playing || now - lastDetail < 5000)) return;
    if (dayChanged && now - lastDetail < 500) return;
  }
  lastDetail = now;
  lastSlowDay = day;
  try {
    detail = currentSnapshot({
      night: true,
      events: state.planet === "jupiter",
    });
    state.zone = observerZone(state.location, state.weather?.ok ? state.weather.timezone : null);
    document.title = `${detail.name} · PlanetWatch`;
    document.body.dataset.planet = detail.id;
    document.body.dataset.moons = detail.moons.length > 0 ? "true" : "false";
    setSkyFinderVisible(detail.id !== "earth");
    syncEarthChrome(detail);
    setLiveFavicon(detail);
    mountReadout(detail);
    paintSlow(detail);
    paintFast(detail);
    paintMenu();
    if (eventsAreOpen()) {
      document.querySelector("#events-open")?.setAttribute("aria-expanded", "true");
      paintSignificantEvents();
    }
    setStatus(null);
  } catch (err) {
    console.error(err);
    setStatus("Could not update the planet");
  }
}

let explainId: string | null = null;
let explainAnchor: HTMLElement | null = null;

function boxOf(el: HTMLElement): Box {
  const rect = el.getBoundingClientRect();
  return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
}

function placeCard(anchor: HTMLElement): void {
  const card = $<HTMLElement>("#explain-card");
  const controls = document.querySelector<HTMLElement>("#controls");
  const rect = anchor.getBoundingClientRect();
  const bar = controls?.getBoundingClientRect();
  const width = Math.min(340, window.innerWidth - 24);
  card.style.width = `${width}px`;
  card.style.maxHeight = "none";
  const cardHeight = Math.max(card.scrollHeight, card.offsetHeight, 160);
  const placed = placeExplainCard({
    anchor: { x: rect.left, y: rect.top, w: rect.width, h: rect.height },
    cardWidth: width,
    cardHeight,
    viewportW: window.innerWidth,
    viewportH: window.innerHeight,
    controls: bar && bar.width > 0 && bar.height > 0 ? { x: bar.left, y: bar.top, w: bar.width, h: bar.height } : null,
  });
  card.style.left = `${placed.left}px`;
  card.style.top = `${placed.top}px`;
  card.style.width = `${placed.width}px`;
  card.style.maxHeight = `${placed.maxHeight}px`;
}

function paintLeader(): void {
  const dialog = $<HTMLDialogElement>("#explain");
  const leader = $<SVGSVGElement>("#explain-leader");
  leader.replaceChildren();
  if (!dialog.open || !explainAnchor) return;
  const card = $<HTMLElement>("#explain-card");
  const width = window.innerWidth;
  const height = window.innerHeight;
  leader.setAttribute("viewBox", `0 0 ${width} ${height}`);
  leader.setAttribute("width", String(width));
  leader.setAttribute("height", String(height));
  const line = leaderLine(boxOf(explainAnchor), boxOf(card));
  if (!line) return;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "line");
  path.setAttribute("x1", String(line.x1));
  path.setAttribute("y1", String(line.y1));
  path.setAttribute("x2", String(line.x2));
  path.setAttribute("y2", String(line.y2));
  leader.append(path);
}

function showExplain(id: string, value: string, source: HTMLElement): void {
  explainId = id;
  explainAnchor = source;
  const copy = popupCopy(id, value, state.location.name, detail?.name ?? "The planet", detail?.id);
  $<HTMLElement>("#explain-kicker").textContent = copy.subtitle;
  $<HTMLElement>("#explain-title").textContent = copy.title;
  $<HTMLElement>("#explain-body").textContent = copy.body;
  const dialog = $<HTMLDialogElement>("#explain");
  if (!dialog.open) dialog.show();
  placeCard(source);
  paintLeader();
  requestAnimationFrame(() => {
    if (!explainAnchor) return;
    placeCard(explainAnchor);
    paintLeader();
  });
}

function frame(now: number): void {
  try {
    const dt = Math.min(0.1, (now - lastStamp) / 1000);
    lastStamp = now;
    if (state.playing) {
      state.offsetMs += dt * state.rate * 1000 * (state.reverse ? -1 : 1);
      clampOffset();
      syncChrome();
    }
    const pose = currentSnapshot();
    if (detail) {
      pose.rise = detail.rise;
      pose.transit = detail.transit;
      pose.set = detail.set;
      pose.best = detail.best;
      pose.moonEvent = detail.moonEvent;
      pose.daysToOpposition = detail.daysToOpposition;
      pose.daysToMaxElongation = detail.daysToMaxElongation;
      pose.maxElongationDeg = detail.maxElongationDeg;
      pose.maxElongationKind = detail.maxElongationKind;
    }
    const live = getStage();
    if (live && canvas) {
      const rect = canvas.getBoundingClientRect();
      live.render(pose, rect.width, rect.height, layoutMode(), state.view, observer());
    }
    paintLabels();
    paintLive(pose);
    paintFast(pose);
    paintEarthSeason(pose);
    if (pose.id !== "earth") skyFinder?.tick(pose);
    refreshDetail(false);
    frameFailures = 0;
  } catch (err) {
    frameFailures += 1;
    console.error(err);
    if (frameFailures === 1) setStatus("Sky view hit a problem");
  }
  if (frameFailures < 30) requestAnimationFrame(frame);
}

function openMenu(): void {
  const drawer = $<HTMLElement>("#drawer");
  drawer.hidden = false;
  $<HTMLButtonElement>("#menu-btn").setAttribute("aria-expanded", "true");
  paintMenu();
  $<HTMLButtonElement>(".mw-close").focus();
}

function closeMenu(): void {
  $<HTMLElement>("#drawer").hidden = true;
  $<HTMLButtonElement>("#menu-btn").setAttribute("aria-expanded", "false");
  $<HTMLButtonElement>("#menu-btn").focus();
}

function setTab(tab: string): void {
  document.body.dataset.panel = tab;
  document.querySelectorAll<HTMLButtonElement>("#tabs button").forEach((btn) => {
    btn.setAttribute("aria-selected", String(btn.dataset.tab === tab));
  });
  document.querySelectorAll(".panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === tab);
  });
  refreshDetail(true);
}

async function loadWeather(): Promise<void> {
  weatherAbort?.abort();
  weatherAbort = new AbortController();
  const signal = weatherAbort.signal;
  const epoch = ++weatherEpoch;
  state.weather = null;
  const result = await fetchWeather(state.location.lat, state.location.lon, signal);
  if (signal.aborted || epoch !== weatherEpoch) return;
  state.weather = result;
  state.zone = observerZone(state.location, result.ok ? result.timezone : null);
  if (detail) {
    paintSlow(detail);
    paintFast(detail);
    paintMenu();
  }
}

function useLocation(choice: Location): void {
  const next = selectLocation(choice);
  if (!next) return;
  state.location = next;
  const box = deviceStorage();
  if (box) writeStoredLocation(box, next);
  state.weather = null;
  state.zone = observerZone(next, null);
  $("#loc-note").textContent = "Location stays on this device.";
  if (!state.picked && state.planet !== "earth") {
    try {
      state.planet = bestPlanetTonight(simDate(), observer());
    } catch (err) {
      console.error(err);
    }
  }
  syncChrome();
  void loadWeather();
  refreshDetail(true);
}

function bindMenu(): void {
  document.querySelector("#menu-btn")?.addEventListener("click", openMenu);
  document.querySelector(".mw-close")?.addEventListener("click", closeMenu);
  document.querySelector(".mw-backdrop")?.addEventListener("click", closeMenu);
}

function wire(): void {
  if (wired) return;
  bindMenu();
  skyFinder = mountSkyFinder({
    snapshot: () => detail,
    zone: () => state.zone,
    isMobile: () => layoutMode() === "mobile",
  });
  wired = true;
  const dialog = document.querySelector<HTMLDialogElement>("#explain");
  try {
    buildMenu();
    bindEarthOrbit();
  } catch (err) {
    console.error(err);
  }
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const locLayer = document.querySelector<HTMLElement>("#loc-layer");
    if (locLayer && !locLayer.hidden) return;
    if (eventsAreOpen()) {
      closeSignificantEvents();
      return;
    }
    const skyLayer = document.querySelector<HTMLElement>("#sky-finder");
    if (skyLayer && !skyLayer.hidden) {
      skyFinder?.close();
      return;
    }
    if (dialog?.open) {
      dialog.close();
      return;
    }
    const viewMenu = document.querySelector<HTMLElement>("#view-menu");
    if (viewMenu && !viewMenu.hidden) {
      closeViewMenu();
      document.querySelector<HTMLButtonElement>("#view-btn")?.focus();
      return;
    }
    const drawer = document.querySelector<HTMLElement>("#drawer");
    if (drawer && !drawer.hidden) closeMenu();
  });
  const locLayer = document.querySelector<HTMLElement>("#loc-layer");
  const locPicker = document.querySelector<HTMLElement>("#loc-picker");
  const locChange = document.querySelector<HTMLButtonElement>("#loc-change");
  if (locLayer && locPicker && locChange) {
    mountLocationPicker({
      layer: locLayer,
      picker: locPicker,
      toggle: locChange,
      current: () => state.location,
      onPlace: (place) => useLocation(place),
    });
  }
  document.querySelector("#view-btn")?.addEventListener("click", (event) => {
    event.stopPropagation();
    const menu = document.querySelector<HTMLElement>("#view-menu");
    if (!menu || menu.hidden) openViewMenu();
    else closeViewMenu();
  });
  document.querySelector("#view-menu")?.addEventListener("click", (event) => {
    const item = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-view]");
    if (!item?.dataset.view || !isViewPreset(item.dataset.view)) return;
    setViewPreset(item.dataset.view);
  });
  document.querySelector("#view-roll")?.addEventListener("input", (event) => {
    const slider = event.target as HTMLInputElement;
    setViewRoll(Number(slider.value));
  });
  document.querySelector("#view-roll-reset")?.addEventListener("click", (event) => {
    event.stopPropagation();
    setView(resetViewAdjust(state.view));
  });
  document.querySelector("#view-roll-flip")?.addEventListener("click", (event) => {
    event.stopPropagation();
    setViewRoll(flipRollDeg(state.view.rollDeg));
  });
  document.querySelector("#view-mirror")?.addEventListener("click", (event) => {
    event.stopPropagation();
    setViewMirror(!state.view.mirror);
  });
  document.addEventListener("mousedown", (event) => {
    const target = event.target as HTMLElement;
    const viewMenu = document.querySelector<HTMLElement>("#view-menu");
    if (viewMenu && !viewMenu.hidden && !target.closest(".view-wrap")) closeViewMenu();
    if (!dialog?.open) return;
    if (document.querySelector("#explain-card")?.contains(target)) return;
    if (target.closest("#readout button[data-id]")) return;
    dialog.close();
  });
  const repositionExplain = (): void => {
    if (!dialog?.open || !explainAnchor) return;
    placeCard(explainAnchor);
    paintLeader();
  };
  try {
    document.querySelector("#readout")?.addEventListener("scroll", repositionExplain, { passive: true });
  window.addEventListener("scroll", repositionExplain, { passive: true });
  document.querySelector("#events-close")?.addEventListener("click", () => closeSignificantEvents());
  document.querySelector(".events-backdrop")?.addEventListener("click", () => closeSignificantEvents());
  $("#readout").addEventListener("click", (event) => {
    const eventsBtn = (event.target as HTMLElement).closest<HTMLButtonElement>("#events-open, .events-pill");
    if (eventsBtn) {
      if (eventsAreOpen()) closeSignificantEvents(false);
      else openSignificantEvents();
      return;
    }
    const see = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-see]");
    if (see?.dataset.see) {
      state.see = see.dataset.see as SeeLevel;
      document.querySelectorAll<HTMLButtonElement>("#readout [data-see]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn === see));
      });
      if (detail) paintFast(detail);
      return;
    }
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-id]");
    if (!button?.dataset.id) return;
    showExplain(button.dataset.id, button.dataset.value ?? button.textContent ?? "", button);
  });
  document.querySelector("#explain-close")?.addEventListener("click", () => dialog?.close());
  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog?.addEventListener("close", () => {
    explainId = null;
    explainAnchor = null;
    document.querySelector<SVGSVGElement>("#explain-leader")?.replaceChildren();
  });
  $("#tabs").addEventListener("click", (event) => {
    const btn = (event.target as HTMLElement).closest("button");
    if (!btn?.dataset.tab) return;
    setTab(btn.dataset.tab);
  });
  $<HTMLButtonElement>("#day-back").addEventListener("click", () => nudge(-86400000));
  $<HTMLButtonElement>("#hour-back").addEventListener("click", () => nudge(-3600000));
  $<HTMLButtonElement>("#hour-fwd").addEventListener("click", () => nudge(3600000));
  $<HTMLButtonElement>("#day-fwd").addEventListener("click", () => nudge(86400000));
  $<HTMLButtonElement>("#now").addEventListener("click", () => {
    state.offsetMs = 0;
    state.playing = false;
    syncChrome();
    refreshDetail(true);
  });
  $<HTMLButtonElement>("#play").addEventListener("click", () => {
    state.playing = !state.playing;
    if (state.playing) state.reverse = false;
    syncChrome();
  });
  $<HTMLButtonElement>("#reverse").addEventListener("click", () => {
    state.reverse = !state.reverse;
    if (state.reverse) state.playing = true;
    syncChrome();
  });
  document.querySelectorAll<HTMLButtonElement>(".speeds button").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.rate = Number(btn.dataset.rate);
      document.querySelectorAll(".speeds button").forEach((other) => {
        other.setAttribute("aria-pressed", String(other === btn));
      });
    });
  });
  $<HTMLInputElement>("#scrub").addEventListener("input", (event) => {
    if (writingScrub) return;
    state.playing = false;
    state.offsetMs = Number((event.target as HTMLInputElement).value) * 3600000;
    syncChrome();
    refreshDetail(true);
  });
  $<HTMLButtonElement>("#loc-btn").addEventListener("click", () => {
    if (!navigator.geolocation) {
      $("#loc-note").textContent = "Location stays on this device. This browser has no location.";
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        useLocation({
          name: "Your location",
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          elevation: pos.coords.altitude ?? 0,
        });
      },
      () => {
        $("#loc-note").textContent = "Location stays on this device. Permission was blocked.";
      },
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 8000 },
    );
  });
  window.addEventListener("resize", () => {
    layoutKey = "";
    if (detail) applyLayout(detail);
    syncChrome();
    refreshDetail(true);
    repositionExplain();
  });
  } catch (err) {
    console.error(err);
  }
}

function nudge(ms: number): void {
  state.offsetMs += ms;
  clampOffset();
  syncChrome();
  refreshDetail(true);
}

function orbitCanvasPoint(event: PointerEvent): { canvas: HTMLCanvasElement; x: number; y: number } | null {
  const canvas = document.querySelector<HTMLCanvasElement>("#orbit-canvas");
  if (!canvas || canvas.clientWidth < 2) return null;
  const rect = canvas.getBoundingClientRect();
  return { canvas, x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function earthLayoutForPointer(): ReturnType<typeof orbitDiagramLayout> | null {
  const canvas = document.querySelector<HTMLCanvasElement>("#orbit-canvas");
  const snap = lastOrbitSnap ?? detail;
  if (!canvas || !snap || canvas.clientWidth < 2) return null;
  return orbitDiagramLayout(snap, state.location, canvas.clientWidth, canvas.clientHeight, layoutMode() === "mobile");
}

function pointerOnEarth(event: PointerEvent): boolean {
  const point = orbitCanvasPoint(event);
  const layout = earthLayoutForPointer();
  if (!point || !layout) return false;
  return hitEarthDot(layout.earth, point.x, point.y);
}

function enterEarthView(): void {
  state.planet = "earth";
  state.picked = true;
  earthTap = null;
  closeSignificantEvents(false);
  closeViewMenu();
  refreshDetail(true);
}

function bindEarthOrbit(): void {
  const canvas = document.querySelector<HTMLCanvasElement>("#orbit-canvas");
  if (!canvas) return;
  canvas.addEventListener("pointermove", (event) => {
    canvas.classList.toggle("earth-hot", pointerOnEarth(event));
  });
  canvas.addEventListener("pointerleave", () => {
    canvas.classList.remove("earth-hot");
  });
  canvas.addEventListener("pointerup", (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    const point = orbitCanvasPoint(event);
    if (!point || !pointerOnEarth(event)) {
      earthTap = null;
      return;
    }
    const now = performance.now();
    const kind = earthTapKind(earthTap, now, point.x, point.y);
    if (kind === "double") {
      enterEarthView();
      return;
    }
    earthTap = { at: now, x: point.x, y: point.y };
    if (!reducedMotion()) earthWiggleStart = now;
  });
  canvas.addEventListener("dblclick", (event) => {
    event.preventDefault();
  });
}

function boot(): void {
  try {
    wire();
  } catch (err) {
    console.error(err);
    if (!wired) {
      bindMenu();
      wired = true;
    }
  }
  try {
    syncChrome();
  } catch (err) {
    console.error(err);
  }
  setStatus("Finding tonight’s planet…");
  try {
    state.zone = observerZone(state.location, null);
    try {
      state.planet = bestPlanetTonight(simDate(), observer());
    } catch (err) {
      console.error(err);
      state.planet = "jupiter";
    }
    void loadWeather();
    refreshDetail(true);
    getStage();
    if (stageFailed) setStatus(detail ? null : "3D view unavailable");
    if (detail) setStatus(null);
  } catch (err) {
    console.error(err);
    setStatus("Could not start the sky view");
  }
  requestAnimationFrame(frame);
  window.setTimeout(() => {
    const status = document.querySelector<HTMLElement>("#status");
    if (status && !status.hidden && detail) status.hidden = true;
  }, 8000);
}

boot();
