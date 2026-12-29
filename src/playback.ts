/** Hours the scrub slider spans on either side of now. One year plus a day. */
export const SCRUB_HOURS = 8784;

/** Safety stop for Play, Reverse, and the step buttons. astronomy-engine stays accurate here. */
export const PLAY_LIMIT_MS = 100 * 365.25 * 24 * 60 * 60 * 1000;

export function clampPlayOffset(ms: number): number {
  if (ms > PLAY_LIMIT_MS) return PLAY_LIMIT_MS;
  if (ms < -PLAY_LIMIT_MS) return -PLAY_LIMIT_MS;
  return ms;
}

/** Slider position in hours. The simulation clock itself is not pulled back. */
export function scrubHoursFor(ms: number): number {
  const hours = ms / 3600000;
  if (hours > SCRUB_HOURS) return SCRUB_HOURS;
  if (hours < -SCRUB_HOURS) return -SCRUB_HOURS;
  return hours;
}

export function formatOffset(ms: number): string {
  if (Math.abs(ms) < 30_000) return "now";
  const sign = ms < 0 ? "−" : "+";
  const span = Math.abs(ms);
  const days = Math.floor(span / 86400000);
  const hours = Math.floor((span % 86400000) / 3600000);
  const mins = Math.floor((span % 3600000) / 60000);
  if (days >= 365) {
    const years = Math.floor(days / 365);
    const rem = days % 365;
    return `${sign}${years}y ${rem}d`;
  }
  if (days > 0) return `${sign}${days}d ${hours}h`;
  if (hours > 0) return `${sign}${hours}h ${mins}m`;
  return `${sign}${mins}m`;
}

/** Browser or device timezone, falling back to UTC when Intl cannot resolve one. */
export function deviceTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone) return "UTC";
    new Intl.DateTimeFormat("en-US", { timeZone: zone }).format(0);
    return zone;
  } catch {
    return "UTC";
  }
}

function zonedYear(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric" }).format(date);
}

/** Compact local stamp matching PlanetWatch's en-US weekday and clock style. */
export function formatScrubWhen(
  date: Date,
  now: Date,
  timeZone: string,
  includeZone = true,
): string {
  const zone = (() => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format(0);
      return timeZone;
    } catch {
      return "UTC";
    }
  })();
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: zonedYear(date, zone) === zonedYear(now, zone) ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: includeZone ? "short" : undefined,
  }).format(date);
}

/** Offset label: `now` while live, otherwise `+1d 0h · Wed, Dec 30, 1:56 PM PST`. */
export function formatScrubStatus(
  offsetMs: number,
  when: Date,
  now: Date,
  timeZone: string,
  includeZone = true,
): string {
  const offset = formatOffset(offsetMs);
  if (offset === "now") return "now";
  return `${offset} · ${formatScrubWhen(when, now, timeZone, includeZone)}`;
}
