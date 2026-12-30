export interface Explanation {
  title: string;
  body: string;
}

export interface PopupCopy {
  title: string;
  subtitle: string;
  body: string;
}

function where(place: string): string {
  if (place === "Los Angeles") return "Los Angeles, the stand-in until this browser shares a location";
  if (place === "Your location") return "your location, which stays on this device";
  return place;
}

const EARTH_TEXTS = (place: string): Record<string, Explanation> => ({
  visibility: {
    title: "Visibility",
    body: `You are standing on Earth at ${place}. This globe is the planet underfoot, drawn from space with its real axial tilt, so the local season is the lean of the axis toward or away from the Sun.`,
  },
  sundistance: {
    title: "Sun distance",
    body: `How far Earth is from the Sun at this moment, in astronomical units and kilometers. One AU is the average Earth–Sun distance. The left-column bar is this same distance, running from perihelion near 0.983 AU to aphelion near 1.017 AU.`,
  },
  rise: {
    title: "Sunrise",
    body: `The next time the Sun rises at ${place}, in your local timezone. The dimmer line is Universal Time. Sunrise is the moment the upper limb of the Sun appears, and the time already includes a typical amount of atmospheric refraction, which lifts the Sun slightly when it is near the horizon.`,
  },
  transit: {
    title: "Solar noon",
    body: `The next time the Sun crosses the north–south line at ${place}. That is local solar noon, when the Sun stands highest for the day. The time is local, with Universal Time underneath.`,
  },
  set: {
    title: "Sunset",
    body: `The next time the Sun sets at ${place}, in your local timezone, with Universal Time underneath. Sunset is the moment the upper limb of the Sun disappears, including a typical amount of atmospheric refraction.`,
  },
  daylength: {
    title: "Day length",
    body: `Hours of daylight at ${place} for the current solar day, from sunrise to sunset. Near the solstices this is short in one hemisphere and long in the other. Polar day and polar night show as 24 h or 0 h.`,
  },
  solaralt: {
    title: "Solar altitude",
    body: `How high the Sun is above the horizon at ${place} right now. 0° is sunrise or sunset, 90° would be straight overhead, and a negative value means the Sun is down. The pin on the globe sits on your city as Earth spins through day and night.`,
  },
  axial: {
    title: "Axial tilt",
    body: `Earth's axis is tipped about 23.4° from the perpendicular to its orbit. The live subsolar latitude is where the Sun is overhead right now: near +23.4° at the June solstice and −23.4° at the December solstice. The globe shows that lean, with ecliptic north up, so the local season is visible.`,
  },
});

export const EARTH_READOUT_IDS = [
  "visibility",
  "sundistance",
  "rise",
  "transit",
  "set",
  "daylength",
  "solaralt",
  "axial",
] as const;

export function explanation(id: string, placeLabel: string, planet: string, bodyId?: string): Explanation {
  const place = where(placeLabel);
  if (bodyId === "earth" || planet === "Earth") {
    return (
      EARTH_TEXTS(place)[id] ?? {
        title: planet,
        body: `A measured property of Earth at ${place} at the selected time.`,
      }
    );
  }
  const texts: Record<string, Explanation> = {
    visibility: {
      title: "Visibility",
      body: `How easy ${planet} is to see from ${place} at this moment. Bright naked eye means a glance will find it once you are facing the right way. Binoculars and Telescope needed mean the planet is up but small or faint. Too close to the Sun means it is lost in glare even if the sky is clear. Low means it is only a few degrees above the horizon, so trees and haze matter.`,
    },
    altitude: {
      title: "Altitude",
      body: `How high ${planet} is above the horizon at ${place}. 0° is the horizon and 90° is straight overhead. A negative altitude means it is below the horizon, so you cannot see it right now. Face the azimuth, then look up by this angle. Planets under about 15° sit in thicker air and look softer.`,
    },
    azimuth: {
      title: "Azimuth",
      body: `The compass direction of ${planet} at ${place}. 0° is north, 90° is east, 180° is south, and 270° is west. The letters are that same direction in words. Turn until you face it, then use the altitude to judge how far above the horizon to look.`,
    },
    rise: {
      title: "Rise",
      body: `The next time ${planet} climbs above the horizon at ${place}, in your local timezone. The dimmer line is Universal Time. Rise already includes a typical amount of atmospheric refraction, which lifts objects slightly when they are near the horizon. The clock under the view steps the picture to other times. Now jumps back to the present.`,
    },
    transit: {
      title: "Highest",
      body: `The next time ${planet} crosses the north–south line overhead at ${place}. That is when it stands highest for this pass, and usually when the air in front of it is thinnest. The time is local, with Universal Time underneath.`,
    },
    set: {
      title: "Set",
      body: `The next time ${planet} drops below the horizon at ${place}, in your local timezone, with Universal Time underneath. Outer planets set a few minutes earlier each day. Mercury and Venus swing from the evening sky to the morning sky instead of keeping a steady nightly march.`,
    },
    best: {
      title: "Best hour",
      body: `A practical time to look from ${place}: the Sun is at least 8° down, and ${planet} is as high as it gets during that dark window. It is not always the same instant as highest, because highest can fall in daylight. The line is blank when the planet stays too low all night.`,
    },
    magnitude: {
      title: "Magnitude",
      body: `How bright ${planet} looks from Earth. The scale runs backwards: 0 is bright, and each step of 1 is about 2.5 times fainter. Venus can pass −4. Jupiter is usually around −2. Uranus is near +6, the edge of naked-eye vision, and Neptune is fainter still. The number already includes the planet's distance and how much of the disk is lit.`,
    },
    diameter: {
      title: "Angular diameter",
      body: `How wide ${planet}'s disk looks on the sky, in arcseconds. One arcsecond is 1/3600 of a degree. The Moon is about 1800″. Jupiter is typically 30–50″, big enough for a small telescope to show belts. Mars swings from a few arcseconds to more than 20″ near opposition. Uranus and Neptune stay a few arcseconds across, which is why they look like stars at low power.`,
    },
    illumination: {
      title: "Illumination",
      body: `The share of ${planet}'s disk that is lit by the Sun, as seen from Earth. 100% is full, with the Sun behind us. Mercury and Venus run from a thin crescent through half to gibbous as they orbit inside us. The outer planets stay nearly full because we see them from close to the Sun's direction. The compass dial and the large planet use this same phase.`,
    },
    distance: {
      title: "Distance",
      body: `The distance from the center of the Earth to the center of ${planet}, in astronomical units and in kilometers. One AU is the average Earth–Sun distance, about 149.6 million km. The bar in the left column is this same distance, drawn between the planet's nearest and farthest approach. Closer means a larger disk and, for the outer planets, a brighter target.`,
    },
    lighttime: {
      title: "Light time",
      body: `How long the sunlight you are seeing has been traveling from ${planet} to Earth. The positions on the screen are already corrected for that delay, so the globe matches the light arriving now rather than where the planet is this instant. Jupiter is tens of minutes away. Neptune is about four hours away.`,
    },
    pole: {
      title: "Pole tilt",
      body: `Which way ${planet}'s north pole is tipped on the sky, and the latitude of the point facing Earth. A pole angle of 0° points the pole at celestial north. The angle grows from north toward the east. The violet bar on the compass bezel is this same direction. Sub-Earth latitude is positive when the north pole leans toward us, which is also the season we see on the globe.`,
    },
    elongation: {
      title: "Elongation",
      body: `How far ${planet} stands from the Sun on the sky, in degrees. Under about 12° it is lost in glare. Mercury and Venus are called morning stars when they are west of the Sun and evening stars when they are east of it. Their greatest elongation is the widest, easiest separation of that apparition. Outer planets can reach 180°, which is opposition.`,
    },
    grs: {
      title: "Great Red Spot",
      body: `The next time Jupiter's Great Red Spot crosses the middle of the disk, in your local timezone. The spot is a storm in the southern belt. A small telescope shows it as a pale oval when it is near the center. The globe is turned so the spot sits at the real System II longitude.`,
    },
    moonevent: {
      title: "Moon event",
      body: `The next shadow or transit of a Galilean moon across Jupiter in the coming hours. A transit is the moon itself crossing the disk. A shadow is the black dot of the moon's shadow, often easier to see. The moon strip above the compass shows where Io, Europa, Ganymede, and Callisto sit east and west of the planet right now.`,
    },
    ringtilt: {
      title: "Ring tilt",
      body: `How open Saturn's rings look from Earth, and which face is tipped toward us. 0° is edge-on, when the rings nearly vanish. A larger angle means a wider ellipse and an easier view of the Cassini division. The sign of the tilt chooses the north or south face. The compass draws the rings at this same opening.`,
    },
    ringspan: {
      title: "Ring span",
      body: `How wide Saturn's rings look from tip to tip, in arcseconds. The outer edge used here is the A ring. The span grows as Saturn gets closer and as the rings open. Compare it with the planet's own angular diameter: the rings are always the wider target.`,
    },
    opposition: {
      title: "Opposition",
      body: `How long until ${planet} stands opposite the Sun, rising near sunset and setting near sunrise. That is when an outer planet is closest, largest, and brightest for the year. The left-column note counts the same days down. Around opposition the planet is up all night.`,
    },
    greatest: {
      title: "Greatest elongation",
      body: `The next time ${planet} reaches its widest angle from the Sun on this apparition. Eastern elongation is the evening sky, after sunset. Western elongation is the morning sky, before sunrise. That week is the easiest time to see Mercury or Venus well clear of the glare. The angle underneath is how far from the Sun it will stand.`,
    },
    sky: {
      title: "Sky",
      body: `Whether ${planet} is currently a morning or evening object, and how far it stands from the Sun. Evening means it sets after the Sun, so look west after sunset. Morning means it rises before the Sun, so look east before dawn. The elongation is the angular gap that keeps it out of the glare.`,
    },
    finder: {
      title: "Finder",
      body: `${planet} is faint enough that the eye usually cannot pick it out of the star field. Use the altitude and azimuth as a finder chart, start at low power, and raise the magnification until the disk shows. Uranus is a tiny blue-green disk. Neptune is smaller and a deeper blue.`,
    },
    sundistance: {
      title: "Sun distance",
      body: `How far Earth is from the Sun at this moment, in astronomical units and kilometers. One AU is the average Earth–Sun distance. The left-column bar is this same distance, running from perihelion near 0.983 AU to aphelion near 1.017 AU.`,
    },
    daylength: {
      title: "Day length",
      body: `Hours of daylight at ${place} for the current solar day, from sunrise to sunset. Near the solstices this is short in one hemisphere and long in the other. Polar day and polar night show as 24 h or 0 h.`,
    },
    solaralt: {
      title: "Solar altitude",
      body: `How high the Sun is above the horizon at ${place} right now. 0° is sunrise or sunset, 90° would be straight overhead, and a negative value means the Sun is down. Scrub the clock and watch this number carry your pin across the terminator.`,
    },
    axial: {
      title: "Axial tilt",
      body: `Earth's axis is tipped 23.4° from the perpendicular to its orbit. The live subsolar latitude is where the Sun is overhead right now: near +23.4° at the June solstice and −23.4° at the December solstice.`,
    },
  };
  return (
    texts[id] ?? {
      title: planet,
      body: `A measured property of ${planet} at the selected time, as seen from ${place}.`,
    }
  );
}

/** Title is the value on the row. The line above it is the row's name. */
export function popupCopy(id: string, value: string, placeLabel: string, planet: string, bodyId?: string): PopupCopy {
  const text = explanation(id, placeLabel, planet, bodyId);
  const title = value.trim() || text.title;
  const subtitle = title.toLowerCase() === text.title.toLowerCase() ? "" : text.title;
  return { title, subtitle, body: text.body };
}
