import type { PlanetSnapshot, SeeLevel } from "./ephemeris";
import { compass, formatAlt, formatMag, formatWhen } from "./ephemeris";

function where(s: PlanetSnapshot, timeZone: string): string {
  if (s.altitudeDeg > 0) {
    return `${formatAlt(s.altitudeDeg)} up in the ${compass(s.azimuthDeg)}`;
  }
  const rise = formatWhen(s.rise, timeZone);
  if (rise) return `below the horizon until it rises around ${rise.local}`;
  const best = formatWhen(s.best, timeZone);
  if (best) return `below the horizon; best look around ${best.local}`;
  return "below the horizon";
}

function phaseWord(pct: number): string {
  if (pct >= 98) return "fully lit";
  if (pct >= 75) return "gibbous";
  if (pct >= 45) return "about half lit";
  if (pct >= 8) return "a crescent";
  return "a thin crescent";
}

export function seeingSentence(level: SeeLevel, s: PlanetSnapshot, timeZone: string): string {
  const place = where(s, timeZone);
  const size = s.angularDiameterArcsec;
  const phase = phaseWord(s.illuminationPct);

  if (s.elongationDeg < 12) {
    return `${s.name} is only ${Math.round(s.elongationDeg)}° from the Sun right now, so it is lost in the glare.`;
  }

  if (s.id === "jupiter") {
    const event = s.moonEvent ? s.moonEvent.text : "the four Galilean moons change places through the night";
    if (level === "eye") {
      return `Jupiter is a bright steady point, ${place}. The moons and the Great Red Spot need more than the eye alone.`;
    }
    if (level === "bino") {
      return `Steady binoculars show Jupiter as a tiny disk ${place}, with up to four starlike moons beside it.`;
    }
    const grs = s.grsTransit ? ` The Great Red Spot crosses the middle of the disk at the time below.` : "";
    return `A small telescope shows the cloud belts on a ${size.toFixed(0)}″ disk ${place}.${grs} ${cap(event)}.`;
  }

  if (s.id === "saturn") {
    const tilt = s.ringTiltDeg == null ? "the rings" : `rings opened ${Math.abs(s.ringTiltDeg).toFixed(1)}° to the ${s.ringFace} face`;
    if (level === "eye") {
      return `Saturn is a warm, steady point ${place}. The eye alone does not show the rings.`;
    }
    if (level === "bino") {
      return `Binoculars show Saturn as a slightly oval glow ${place}. The ring tilt is easier in a telescope.`;
    }
    return `A small telescope shows the ${tilt}, spanning about ${s.ringSpanArcsec?.toFixed(0) ?? "—"}″, with Titan nearby as a brighter moon.`;
  }

  if (s.id === "mars") {
    const opp = s.daysToOpposition == null ? "" : ` Opposition is ${Math.round(s.daysToOpposition)} days away.`;
    if (level === "eye") {
      return `Mars is a distinct orange point ${place}, ${size.toFixed(1)}″ across — color is the thing the eye can use.${opp}`;
    }
    if (level === "bino") {
      return `Binoculars make the orange color obvious ${place}. The disk is still only ${size.toFixed(1)}″.${opp}`;
    }
    return size > 10
      ? `At ${size.toFixed(1)}″ a telescope can show the polar cap and dark markings on the ${phase} disk.${opp}`
      : `The disk is only ${size.toFixed(1)}″, so even a telescope shows a small ${phase} orange ball.${opp}`;
  }

  if (s.id === "venus" || s.id === "mercury") {
    const sky = s.visibility === "morning" ? "morning" : "evening";
    const gel =
      s.daysToMaxElongation != null && s.maxElongationKind
        ? ` Greatest ${s.maxElongationKind} elongation is in ${Math.round(s.daysToMaxElongation)} days.`
        : "";
    if (level === "eye") {
      return `${s.name} is ${phase} in the ${sky} sky, ${place}, ${Math.round(s.elongationDeg)}° from the Sun.${gel}`;
    }
    if (level === "bino") {
      return `Binoculars show ${s.name} as ${phase} and ${size.toFixed(0)}″ across, ${place}.${gel}`;
    }
    return `A telescope shows a sharp ${phase} ${size.toFixed(0)}″ disk, ${Math.round(s.illuminationPct)}% lit, ${place}.${gel}`;
  }

  const mag = formatMag(s.magnitude);
  if (level === "scope" || s.id === "neptune") {
    return `${s.name} is magnitude ${mag}, a tiny ${s.id === "uranus" ? "blue-green" : "blue"} disk ${size.toFixed(1)}″ across. Use the altitude and azimuth as a finder, ${place}.`;
  }
  if (level === "bino") {
    return `${s.name} is a faint starlike point at magnitude ${mag}, ${place}. A telescope is what shows the disk.`;
  }
  return `${s.name} is magnitude ${mag}, too faint for a casual naked-eye look. It is ${place}.`;
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export interface Highlight {
  id: string;
  k: string;
  v: string;
  sub?: string;
}

export function highlightRows(s: PlanetSnapshot, timeZone: string): Highlight[] {
  const rows: Highlight[] = [];
  if (s.id === "jupiter") {
    const grs = formatWhen(s.grsTransit, timeZone);
    rows.push({
      id: "grs",
      k: "Great Red Spot",
      v: grs ? grs.local : "—",
      sub: grs ? `${grs.ut} · next central-meridian transit` : undefined,
    });
    const ev = s.moonEvent ? formatWhen(s.moonEvent.time, timeZone) : null;
    rows.push({
      id: "moonevent",
      k: "Moon event",
      v: s.moonEvent ? s.moonEvent.text : "None in the next 36 hours",
      sub: ev ? `${ev.local} · ${ev.ut}` : undefined,
    });
  } else if (s.id === "saturn" && s.ringTiltDeg != null) {
    const face = s.ringFace === "edge" ? "edge-on" : `${s.ringFace} face`;
    rows.push({
      id: "ringtilt",
      k: "Ring tilt",
      v: `${Math.abs(s.ringTiltDeg).toFixed(1)}° · ${face}`,
    });
    rows.push({
      id: "ringspan",
      k: "Ring span",
      v: s.ringSpanArcsec != null ? `${s.ringSpanArcsec.toFixed(1)}″` : "—",
    });
  } else if (s.id === "mars") {
    rows.push({ id: "diameter", k: "Apparent diameter", v: `${s.angularDiameterArcsec.toFixed(1)}″` });
    rows.push({
      id: "opposition",
      k: "Next opposition",
      v: s.daysToOpposition != null ? `${Math.round(s.daysToOpposition)} days` : "—",
    });
  } else if (s.id === "mercury" || s.id === "venus") {
    const sky = s.visibility === "morning" ? "Morning sky" : "Evening sky";
    rows.push({ id: "sky", k: "Sky", v: `${sky} · ${Math.round(s.elongationDeg)}° elongation` });
    if (s.daysToMaxElongation != null && s.maxElongationKind) {
      rows.push({
        id: "greatest",
        k: "Greatest elongation",
        v: `${s.maxElongationKind} in ${Math.round(s.daysToMaxElongation)} days`,
        sub: s.maxElongationDeg != null ? `${s.maxElongationDeg.toFixed(0)}° from the Sun` : undefined,
      });
    }
  } else {
    rows.push({
      id: "finder",
      k: "Finder",
      v: `Magnitude ${formatMag(s.magnitude)} · ${s.angularDiameterArcsec.toFixed(1)}″`,
      sub: "Star-like at low power. Match the altitude and azimuth, then increase magnification.",
    });
  }
  if (s.id !== "mars" && s.id !== "mercury" && s.id !== "venus" && s.daysToOpposition != null) {
    rows.push({
      id: "opposition",
      k: "Next opposition",
      v: `${Math.round(s.daysToOpposition)} days`,
    });
  }
  return rows;
}
