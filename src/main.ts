import { seeingSentence, highlightRows } from "./copy";
import { drawDial, drawOrbit, updateDistance } from "./diagrams";
import {
  PLANETS,
  bestPlanetTonight,
  compass,
  formatAlt,
  formatMag,
  formatWhen,
  makeObserver,
  planetSnapshot,
  quickLook,
  type Location,
  type PlanetId,
  type PlanetSnapshot,
  type SeeLevel,
} from "./ephemeris";
import { drawPlanetIcon, setLiveFavicon } from "./icons";
import { mountLocationPicker } from "./location-picker";
import { observerZone, readStoredLocation, selectLocation, writeStoredLocation } from "./place";
import { PlanetStage } from "./scene";
import { fetchWeather, formatTemps, weatherName, weatherSvg, type Weather } from "./weather";

const MAX_OFFSET = 8784 * 3600000;

function deviceStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

const initialLocation = readStoredLocation(deviceStorage());
const state = {
  planet: "jupiter" as PlanetId,
  offsetMs: 0,
  playing: false,
  reverse: false,
  rate: 86400,
  see: "eye" as SeeLevel,
  location: initialLocation,
  picked: false,
  weather: null as Weather | null,
  zone: observerZone(initialLocation, null),
};

const $ = <T extends Element>(sel: string) => document.querySelector<T>(sel)!;
const canvas = $<HTMLCanvasElement>("#planet");
const stage = new PlanetStage(canvas);
let detail: PlanetSnapshot | null = null;
let lastDetail = 0;
let lastStamp = performance.now();
let weatherAbort: AbortController | null = null;
let weatherEpoch = 0;

function simDate(): Date {
  return new Date(Date.now() + state.offsetMs);
}

function observer() {
  return makeObserver(state.location);
}

function layoutMode(): "desktop" | "mobile" {
  return window.innerWidth <= 860 ? "mobile" : "desktop";
}

function clampOffset(): void {
  state.offsetMs = Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, state.offsetMs));
}

function formatOffset(ms: number): string {
  if (Math.abs(ms) < 30_000) return "now";
  const sign = ms < 0 ? "−" : "+";
  const a = Math.abs(ms);
  const days = Math.floor(a / 86400000);
  const hours = Math.floor((a % 86400000) / 3600000);
  const mins = Math.floor((a % 3600000) / 60000);
  if (days > 0) return `${sign}${days}d ${hours}h`;
  if (hours > 0) return `${sign}${hours}h ${mins}m`;
  return `${sign}${mins}m`;
}

function syncChrome(): void {
  const scrub = $<HTMLInputElement>("#scrub");
  scrub.value = String(Math.round(state.offsetMs / 3600000));
  const live = $("#live-flag");
  const on = !state.playing && Math.abs(state.offsetMs) < 2000;
  live.classList.toggle("on", on);
  live.classList.toggle("ff", state.playing);
  live.textContent = on ? "Live" : state.playing ? (state.reverse ? "Reverse" : "Play") : "Set";
  $("#offset-label").textContent = formatOffset(state.offsetMs);
  $<HTMLButtonElement>("#play").setAttribute("aria-pressed", String(state.playing));
  $<HTMLButtonElement>("#reverse").setAttribute("aria-pressed", String(state.reverse));
  $("#loc-label").textContent = state.location.name;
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

function row(k: string, value: string, sub?: string): string {
  return `<div class="row"><div class="k">${k}</div><div class="v">${value}${sub ? `<span class="ut">${sub}</span>` : ""}</div></div>`;
}

function whenRow(k: string, date: Date | null): string {
  const formatted = formatWhen(date, state.zone);
  if (!formatted) return row(k, "—");
  return row(k, formatted.local, formatted.ut);
}

function paintReadout(snap: PlanetSnapshot): void {
  const box = $("#readout");
  const cloud = state.weather?.ok
    ? `${Math.round(state.weather.cloud)}% cloud cover · ${weatherName(state.weather.code, state.weather.cloud)}`
    : state.weather
      ? "Cloud cover unavailable"
      : "Checking the sky…";
  const sentence = seeingSentence(state.see, snap, state.zone);
  const highlights = highlightRows(snap, state.zone)
    .map((h) => row(h.k, h.v, h.sub))
    .join("");
  const az = `${Math.round(snap.azimuthDeg)}° ${compass(snap.azimuthDeg)}`;
  box.innerHTML = `
    <h2>${snap.name}</h2>
    <div class="row"><div class="k">Visibility</div><div class="v"><span class="badge">${snap.badge}</span></div></div>
    <p class="cloud-line">${cloud}</p>
    <div class="k">What you'll see</div>
    <div class="see-toggle" role="group" aria-label="What you'll see">
      <button type="button" data-see="eye" aria-pressed="${state.see === "eye"}">Naked eye</button>
      <button type="button" data-see="bino" aria-pressed="${state.see === "bino"}">Binoculars</button>
      <button type="button" data-see="scope" aria-pressed="${state.see === "scope"}">Telescope</button>
    </div>
    <p class="see-text">${sentence}</p>
    ${row("Altitude", formatAlt(snap.altitudeDeg))}
    ${row("Azimuth", az)}
    ${whenRow("Rise", snap.rise)}
    ${whenRow("Highest", snap.transit)}
    ${whenRow("Set", snap.set)}
    ${whenRow("Best hour", snap.best)}
    ${row("Magnitude", formatMag(snap.magnitude))}
    ${row("Angular diameter", `${snap.angularDiameterArcsec.toFixed(1)}″`)}
    ${row("Illumination", `${Math.round(snap.illuminationPct)}%`)}
    ${row("Distance", `${snap.distanceAu.toFixed(2)} AU`, `${(snap.distanceKm / 1e6).toFixed(1)} million km`)}
    ${row("Elongation", `${Math.round(snap.elongationDeg)}°`, snap.visibility === "morning" || snap.visibility === "evening" ? `${snap.visibility} sky` : undefined)}
    ${highlights}
  `;
  box.querySelectorAll<HTMLButtonElement>("[data-see]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.see = btn.dataset.see as SeeLevel;
      if (detail) paintReadout(detail);
    });
  });
}

function paintLabels(): void {
  const host = $("#labels");
  host.innerHTML = stage.labels
    .map((label) => `<span class="label moon" style="left:${label.x}px;top:${label.y}px">${label.name}</span>`)
    .join("");
}

function refreshDetail(force = false): void {
  const now = performance.now();
  if (!force && detail && now - lastDetail < 450) return;
  lastDetail = now;
  detail = planetSnapshot(state.planet, simDate(), observer(), {
    night: true,
    events: state.planet === "jupiter",
  });
  state.zone = observerZone(state.location, state.weather?.ok ? state.weather.timezone : null);
  document.title = `${detail.name} · PlanetWatch`;
  document.body.dataset.planet = detail.id;
  setLiveFavicon(detail);
  paintReadout(detail);
  updateDistance(detail);
  const orbit = $<HTMLCanvasElement>("#orbit-canvas");
  const dial = $<HTMLCanvasElement>("#dial-2d");
  if (orbit.clientWidth > 0) drawOrbit(orbit, detail, state.location);
  if (dial.clientWidth > 0) drawDial(dial, detail);
  paintMenu();
  const status = $<HTMLElement>("#status");
  status.hidden = true;
}

function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastStamp) / 1000);
  lastStamp = now;
  if (state.playing) {
    state.offsetMs += dt * state.rate * 1000 * (state.reverse ? -1 : 1);
    clampOffset();
    syncChrome();
  }
  const pose = planetSnapshot(state.planet, simDate(), observer());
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
  const rect = canvas.getBoundingClientRect();
  stage.render(pose, rect.width, rect.height, layoutMode());
  paintLabels();
  refreshDetail(false);
  requestAnimationFrame(frame);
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
    paintReadout(detail);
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
  if (!state.picked) state.planet = bestPlanetTonight(simDate(), observer());
  syncChrome();
  void loadWeather();
  refreshDetail(true);
}

function wire(): void {
  buildMenu();
  $("#menu-btn").addEventListener("click", openMenu);
  $(".mw-close").addEventListener("click", closeMenu);
  $(".mw-backdrop").addEventListener("click", closeMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!$<HTMLElement>("#loc-layer").hidden) return;
    if (!$<HTMLElement>("#drawer").hidden) closeMenu();
  });
  mountLocationPicker({
    layer: $<HTMLElement>("#loc-layer"),
    picker: $<HTMLElement>("#loc-picker"),
    toggle: $<HTMLButtonElement>("#loc-change"),
    current: () => state.location,
    onPlace: (place) => useLocation(place),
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
  window.addEventListener("resize", () => refreshDetail(true));
}

function nudge(ms: number): void {
  state.offsetMs += ms;
  clampOffset();
  syncChrome();
  refreshDetail(true);
}

function boot(): void {
  wire();
  syncChrome();
  const status = $<HTMLElement>("#status");
  status.hidden = false;
  status.textContent = "Finding tonight’s planet…";
  state.zone = observerZone(state.location, null);
  state.planet = bestPlanetTonight(simDate(), observer());
  void loadWeather();
  refreshDetail(true);
  requestAnimationFrame(frame);
}

boot();
