import type { Location } from "./ephemeris";
import {
  PRESET_PLACES,
  choicesFromHits,
  formatLatLon,
  locationFromCoordinateText,
  parseDegrees,
  presetChoices,
  searchCities,
  selectLocation,
} from "./place";

export function mountLocationPicker(options: {
  layer: HTMLElement;
  picker: HTMLElement;
  toggle: HTMLButtonElement;
  current: () => Location;
  onPlace: (place: Location) => void;
}): void {
  const search = options.picker.querySelector<HTMLInputElement>("#loc-search")!;
  const results = options.picker.querySelector<HTMLElement>("#loc-results")!;
  const status = options.picker.querySelector<HTMLElement>("#loc-search-status")!;
  const presets = options.picker.querySelector<HTMLElement>("#loc-presets")!;
  const latInput = options.picker.querySelector<HTMLInputElement>("#loc-lat")!;
  const lonInput = options.picker.querySelector<HTMLInputElement>("#loc-lon")!;
  const manual = options.picker.querySelector<HTMLFormElement>("#loc-manual")!;
  const manualError = options.picker.querySelector<HTMLElement>("#loc-manual-error")!;
  const closeBtn = options.picker.querySelector<HTMLButtonElement>("#loc-close")!;
  const backdrop = options.layer.querySelector<HTMLButtonElement>(".loc-backdrop")!;

  let active = -1;
  let generation = 0;
  let timer = 0;
  let controller: AbortController | null = null;

  for (const preset of PRESET_PLACES) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = preset.name;
    if (preset.name === "Los Angeles") button.title = "Reset to Los Angeles";
    button.addEventListener("click", () => {
      const place = selectLocation(preset);
      if (place) choose(place);
    });
    presets.append(button);
  }

  function choose(place: Location): void {
    options.onPlace(place);
    close(true);
  }

  function near(a: Location, b: Location): boolean {
    return Math.abs(a.lat - b.lat) < 0.25 && Math.abs(a.lon - b.lon) < 0.25;
  }

  function markCurrent(): void {
    const here = options.current();
    for (const button of presets.querySelectorAll("button")) {
      const preset = PRESET_PLACES.find((place) => place.name === button.textContent);
      button.setAttribute("aria-pressed", String(!!preset && near(preset, here)));
    }
  }

  function setInert(on: boolean): void {
    for (const sel of ["#app", ".mw-nav", ".sky-find-nav", "#drawer"]) {
      document.querySelector(sel)?.toggleAttribute("inert", on);
    }
  }

  function position(): void {
    const anchor = options.toggle.getBoundingClientRect();
    const margin = 12;
    const width = Math.min(320, window.innerWidth - margin * 2);
    options.picker.style.width = `${width}px`;
    const height = options.picker.offsetHeight;
    let left = anchor.left;
    if (left + width > window.innerWidth - margin) left = anchor.right - width;
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
    let top = anchor.bottom + 8;
    if (top + height > window.innerHeight - margin) top = anchor.top - height - 8;
    top = Math.max(margin, Math.min(top, window.innerHeight - height - margin));
    options.picker.style.left = `${Math.round(left)}px`;
    options.picker.style.top = `${Math.round(top)}px`;
  }

  function paintActive(): void {
    const buttons = [...results.querySelectorAll("button")];
    buttons.forEach((button, index) => {
      button.setAttribute("aria-selected", String(index === active));
    });
    const current = active >= 0 ? buttons[active] : undefined;
    if (current) search.setAttribute("aria-activedescendant", current.id);
    else search.removeAttribute("aria-activedescendant");
  }

  function showChoices(next: { label: string; location: Location }[]): void {
    active = next.length ? 0 : -1;
    results.replaceChildren();
    next.forEach((choice, index) => {
      const item = document.createElement("li");
      item.setAttribute("role", "presentation");
      const button = document.createElement("button");
      button.type = "button";
      button.id = `loc-hit-${index}`;
      button.setAttribute("role", "option");
      button.textContent = choice.label;
      button.title = choice.label;
      button.addEventListener("click", () => choose(choice.location));
      button.addEventListener("pointerenter", () => {
        active = index;
        paintActive();
      });
      item.append(button);
      results.append(item);
    });
    results.hidden = next.length === 0;
    search.setAttribute("aria-expanded", String(next.length > 0));
    paintActive();
  }

  function isAbort(err: unknown): boolean {
    return err instanceof Error && err.name === "AbortError";
  }

  async function runSearch(query: string): Promise<void> {
    const token = ++generation;
    controller?.abort();
    controller = new AbortController();
    const direct = locationFromCoordinateText(query);
    if (direct) {
      showChoices([{ label: direct.name, location: direct }]);
      status.textContent = "";
      if (!options.layer.hidden) position();
      return;
    }
    const name = query.trim();
    if (name.length < 2) {
      showChoices([]);
      status.textContent = "";
      if (!options.layer.hidden) position();
      return;
    }
    status.textContent = "Searching…";
    if (!options.layer.hidden) position();
    try {
      const found = await searchCities(name, fetch, controller.signal);
      if (token !== generation) return;
      const choices = choicesFromHits(found);
      if (choices.length) {
        showChoices(choices);
        status.textContent = "";
      } else {
        const fallback = presetChoices(name);
        showChoices(fallback);
        status.textContent = fallback.length
          ? "No matches online. Showing saved cities."
          : "No matches. Pick a city below or enter latitude and longitude.";
      }
    } catch (err) {
      if (token !== generation || isAbort(err)) return;
      const fallback = presetChoices(name);
      showChoices(fallback);
      status.textContent = fallback.length
        ? "Search is unavailable. Showing saved cities."
        : "Search is unavailable. Pick a city below or enter latitude and longitude.";
    }
    if (!options.layer.hidden) position();
  }

  function open(): void {
    const here = options.current();
    latInput.value = here.lat.toFixed(4);
    lonInput.value = here.lon.toFixed(4);
    manualError.textContent = "";
    markCurrent();
    options.layer.hidden = false;
    options.toggle.setAttribute("aria-expanded", "true");
    setInert(true);
    position();
    search.focus();
  }

  function close(restoreFocus: boolean): void {
    if (options.layer.hidden) return;
    options.layer.hidden = true;
    options.toggle.setAttribute("aria-expanded", "false");
    setInert(false);
    window.clearTimeout(timer);
    controller?.abort();
    if (restoreFocus) options.toggle.focus();
  }

  options.toggle.addEventListener("click", () => {
    if (options.layer.hidden) open();
    else close(false);
  });
  closeBtn.addEventListener("click", () => close(true));
  backdrop.addEventListener("click", () => close(true));

  search.addEventListener("input", () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void runSearch(search.value);
    }, 220);
  });
  search.addEventListener("keydown", (event) => {
    const buttons = [...results.querySelectorAll("button")];
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!buttons.length) return;
      active = Math.min(buttons.length - 1, active + 1);
      paintActive();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!buttons.length) return;
      active = Math.max(0, active - 1);
      paintActive();
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (!results.hidden && active >= 0 && buttons[active]) {
        buttons[active].click();
        return;
      }
      window.clearTimeout(timer);
      void runSearch(search.value);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  });

  manual.addEventListener("submit", (event) => {
    event.preventDefault();
    const latitude = parseDegrees(latInput.value, 90);
    const longitude = parseDegrees(lonInput.value, 180);
    const place =
      latitude == null || longitude == null
        ? null
        : selectLocation({
            name: formatLatLon(latitude, longitude),
            lat: latitude,
            lon: longitude,
            elevation: 0,
          });
    if (!place) {
      manualError.textContent = "Enter a latitude from −90 to 90 and a longitude from −180 to 180.";
      return;
    }
    manualError.textContent = "";
    choose(place);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || options.layer.hidden) return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  });
  window.addEventListener("resize", () => {
    if (!options.layer.hidden) position();
  });
  window.addEventListener(
    "scroll",
    () => {
      if (!options.layer.hidden) position();
    },
    true,
  );
}
