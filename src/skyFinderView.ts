import { compass, formatWhen, type PlanetSnapshot } from "./ephemeris";
import {
  formatSignedAlt,
  formatTiltCue,
  formatTurnCue,
  isLockedOn,
  isUsableOrientationEvent,
  pointingFromSample,
  readScreenAngle,
  requestOrientationPermission,
  sampleFromEvent,
  sensorsCapable,
  smoothAngle,
  smoothLinear,
  tiltCue,
  turnCue,
} from "./skyFinder";

export interface SkyFinderHost {
  snapshot: () => PlanetSnapshot | null;
  zone: () => string;
  isMobile: () => boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function el<T extends Element>(sel: string): T | null {
  return document.querySelector<T>(sel);
}

function svg<K extends keyof SVGElementTagNameMap>(name: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export function mountSkyFinder(host: SkyFinderHost): { tick: (snap: PlanetSnapshot) => void; close: () => void } {
  const nav = el<HTMLElement>(".sky-find-nav");
  const openBtn = el<HTMLButtonElement>("#sky-find-btn");
  const layer = el<HTMLElement>("#sky-finder");
  const closeBtn = el<HTMLButtonElement>("#sky-find-close");
  const backdrop = el<HTMLButtonElement>(".sky-find-backdrop");
  const enableBtn = el<HTMLButtonElement>("#sky-find-enable");
  const dial = el<SVGSVGElement>("#sky-find-dial");
  if (!nav || !openBtn || !layer || !closeBtn || !backdrop || !enableBtn || !dial) {
    return { tick: () => undefined, close: () => undefined };
  }
  const ui = { openBtn, layer, closeBtn, backdrop, enableBtn, dial };

  const rose = svg("g", { id: "sky-find-rose" });
  const cardinals = svg("g", { id: "sky-find-cardinals" });
  const planetMark = svg("g", { id: "sky-find-planet" });
  ui.dial.replaceChildren();
  buildDial(ui.dial, rose, cardinals, planetMark);

  let live = false;
  let listening = false;
  let heading: number | null = null;
  let altitude: number | null = null;
  let lastSnap: PlanetSnapshot | null = null;
  let absoluteSeen = false;

  const onAbsolute = (event: DeviceOrientationEvent): void => {
    if (!isUsableOrientationEvent(event, true)) return;
    absoluteSeen = true;
    ingest(event);
  };
  const onRelative = (event: DeviceOrientationEvent): void => {
    if (absoluteSeen) return;
    if (!isUsableOrientationEvent(event, false)) return;
    ingest(event);
  };

  function ingest(event: DeviceOrientationEvent): void {
    const pointing = pointingFromSample(sampleFromEvent(event), readScreenAngle());
    if (!pointing) return;
    heading = smoothAngle(heading, pointing.headingDeg);
    altitude = smoothLinear(altitude, pointing.altitudeDeg);
    live = true;
    paint(lastSnap ?? host.snapshot());
  }

  function startSensors(): void {
    if (listening) return;
    listening = true;
    absoluteSeen = false;
    window.addEventListener("deviceorientationabsolute", onAbsolute);
    window.addEventListener("deviceorientation", onRelative);
  }

  function stopSensors(): void {
    if (!listening) return;
    listening = false;
    window.removeEventListener("deviceorientationabsolute", onAbsolute);
    window.removeEventListener("deviceorientation", onRelative);
    live = false;
    heading = null;
    altitude = null;
  }

  function paint(snap: PlanetSnapshot | null): void {
    if (!snap || ui.layer.hidden) return;
    lastSnap = snap;
    const name = el<HTMLElement>("#sky-find-name");
    const az = el<HTMLElement>("#sky-find-az");
    const alt = el<HTMLElement>("#sky-find-alt");
    const turn = el<HTMLElement>("#sky-find-turn");
    const tilt = el<HTMLElement>("#sky-find-tilt");
    const lock = el<HTMLElement>("#sky-find-lock");
    const below = el<HTMLElement>("#sky-find-below");
    const card = el<HTMLElement>("#sky-find-card");
    if (name) name.textContent = snap.name;
    if (az) az.textContent = `${Math.round(snap.azimuthDeg)}° ${compass(snap.azimuthDeg)}`;
    if (alt) alt.textContent = formatSignedAlt(snap.altitudeDeg);

    const headingUp = live && heading != null;
    const dialRotation = headingUp ? -heading! : 0;
    rose.setAttribute("transform", `rotate(${dialRotation} 120 120)`);
    placeCardinals(cardinals, dialRotation);
    planetMark.setAttribute("transform", `rotate(${snap.azimuthDeg + dialRotation} 120 120)`);

    const locked =
      headingUp && altitude != null && isLockedOn(heading!, altitude, snap.azimuthDeg, snap.altitudeDeg);
    card?.classList.toggle("locked", locked);
    ui.dial.classList.toggle("locked", locked);

    if (turn) {
      turn.hidden = !headingUp;
      if (headingUp) turn.textContent = formatTurnCue(turnCue(heading!, snap.azimuthDeg));
    }
    if (tilt) {
      tilt.hidden = !(live && altitude != null);
      if (live && altitude != null) tilt.textContent = formatTiltCue(tiltCue(altitude, snap.altitudeDeg));
    }
    if (lock) {
      lock.hidden = !locked;
      if (locked) lock.textContent = `Aimed at ${snap.name}`;
    }

    paintAltitude(snap.altitudeDeg, live ? altitude : null);

    const under = snap.altitudeDeg < 0;
    if (below) {
      below.hidden = !under;
      if (under) {
        const when = formatWhen(snap.rise, host.zone());
        below.textContent = when ? `Below the horizon · rises ${when.local}` : "Below the horizon";
      }
    }

    const canEnable = sensorsCapable() && !live;
    ui.enableBtn.hidden = !canEnable;
  }

  function open(): void {
    if (!host.isMobile()) return;
    const drawer = document.querySelector<HTMLElement>("#drawer");
    if (drawer && !drawer.hidden) {
      drawer.hidden = true;
      document.querySelector<HTMLButtonElement>("#menu-btn")?.setAttribute("aria-expanded", "false");
    }
    ui.layer.hidden = false;
    ui.openBtn.setAttribute("aria-expanded", "true");
    document.body.classList.add("sky-find-open");
    paint(host.snapshot());
    ui.closeBtn.focus();
  }

  function close(): void {
    if (ui.layer.hidden) return;
    stopSensors();
    ui.layer.hidden = true;
    ui.openBtn.setAttribute("aria-expanded", "false");
    document.body.classList.remove("sky-find-open");
    paintIdle();
    if (host.isMobile()) ui.openBtn.focus();
  }

  function paintIdle(): void {
    ui.enableBtn.hidden = true;
    el<HTMLElement>("#sky-find-card")?.classList.remove("locked");
    ui.dial.classList.remove("locked");
  }

  async function enableFromGesture(): Promise<void> {
    const granted = await requestOrientationPermission();
    if (!granted) {
      live = false;
      ui.enableBtn.hidden = !sensorsCapable();
      return;
    }
    startSensors();
    paint(lastSnap ?? host.snapshot());
  }

  ui.openBtn.addEventListener("click", () => {
    const permission = sensorsCapable() ? requestOrientationPermission() : Promise.resolve(false);
    open();
    void permission.then((granted) => {
      if (!ui.layer.hidden && granted) startSensors();
      paint(lastSnap ?? host.snapshot());
    });
  });
  ui.enableBtn.addEventListener("click", () => {
    void enableFromGesture();
  });
  ui.closeBtn.addEventListener("click", close);
  ui.backdrop.addEventListener("click", close);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !ui.layer.hidden) {
      event.preventDefault();
      close();
    }
  });
  window.addEventListener("resize", () => {
    if (!host.isMobile()) close();
  });

  return {
    tick: (snap) => {
      if (!ui.layer.hidden) paint(snap);
    },
    close,
  };
}

function buildDial(root: SVGSVGElement, rose: SVGGElement, cardinals: SVGGElement, planetMark: SVGGElement): void {
  root.setAttribute("viewBox", "0 0 240 240");
  root.append(
    svg("circle", { cx: "120", cy: "120", r: "108", class: "sky-ring" }),
    svg("circle", { cx: "120", cy: "120", r: "78", class: "sky-ring-inner" }),
  );
  for (let deg = 0; deg < 360; deg += 30) {
    const major = deg % 90 === 0;
    const tick = svg("line", {
      x1: "120",
      y1: major ? "18" : "22",
      x2: "120",
      y2: major ? "32" : "28",
      class: major ? "sky-tick major" : "sky-tick",
      transform: `rotate(${deg} 120 120)`,
    });
    rose.append(tick);
  }
  for (const [label, deg] of [
    ["N", 0],
    ["E", 90],
    ["S", 180],
    ["W", 270],
  ] as const) {
    const text = svg("text", {
      class: label === "N" ? "sky-cardinal north" : "sky-cardinal",
      "data-cardinal": String(deg),
    });
    text.textContent = label;
    cardinals.append(text);
  }
  placeCardinals(cardinals, 0);
  planetMark.append(
    svg("polygon", { points: "120,28 112,48 128,48", class: "sky-planet-mark" }),
    svg("circle", { cx: "120", cy: "120", r: "5", class: "sky-planet-dot" }),
  );
  root.append(
    rose,
    cardinals,
    planetMark,
    svg("polygon", { points: "120,8 114,20 126,20", class: "sky-lubber" }),
    svg("circle", { cx: "120", cy: "120", r: "16", class: "sky-reticle" }),
  );
}

function paintAltitude(targetAlt: number, phoneAlt: number | null): void {
  const target = el<HTMLElement>("#sky-find-alt-target");
  const phone = el<HTMLElement>("#sky-find-alt-phone");
  if (target) target.style.top = `${altToPct(targetAlt)}%`;
  if (phone) {
    phone.hidden = phoneAlt == null;
    if (phoneAlt != null) phone.style.top = `${altToPct(phoneAlt)}%`;
  }
}

function placeCardinals(cardinals: SVGGElement, dialRotation: number): void {
  cardinals.querySelectorAll<SVGTextElement>("[data-cardinal]").forEach((text) => {
    const deg = Number(text.dataset.cardinal) + dialRotation;
    const rad = (deg * Math.PI) / 180;
    const x = 120 + 58 * Math.sin(rad);
    const y = 120 - 58 * Math.cos(rad);
    text.setAttribute("x", String(x));
    text.setAttribute("y", String(y + 4));
    text.removeAttribute("transform");
  });
}

function altToPct(altitudeDeg: number): number {
  const clamped = Math.max(-90, Math.min(90, altitudeDeg));
  return ((90 - clamped) / 180) * 100;
}
