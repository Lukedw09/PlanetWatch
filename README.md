# PlanetWatch

Live views of Mercury, Venus, Mars, Jupiter, Saturn, Uranus, and Neptune from your location. A sister app to [MoonWatch](https://github.com/Lukedw09/Moon).

PlanetWatch is a static site. Positions, phases, Jupiter’s moons, and Saturn’s ring tilt are computed in the browser with [astronomy-engine](https://github.com/cosinekitty/astronomy). The globes use equirectangular maps from [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0), based on NASA imagery, with NASA/USGS MOLA relief on Mars and crater relief shaded from the MESSENGER mosaic on Mercury. The same set supplies the Earth day and night maps used by the hidden Earth view. Near live time, that globe also drapes the latest NASA GIBS VIIRS true-color composite as a soft cloud layer; the layer fades out when the clock is scrubbed more than about six hours from now, and it is simply omitted if the imagery cannot be loaded. Moon globes use public-domain [USGS Astrogeology](https://astrogeology.usgs.gov/) mosaics from NASA Galileo, Voyager, Cassini, and Viking images (Titan is a Cassini-style visible haze). A flat color shows immediately if a map is still loading, and each planet’s moons load only when that planet is on screen. Current cloud cover and temperature come from [Open-Meteo](https://open-meteo.com/) when the network allows.

The default observer is Los Angeles (34.0522° N, 118.2437° W). **Change** searches for a city, or takes a latitude and longitude. **Use my location** reads the browser’s location. Either way the place stays on this device, and rise, highest, set, and best hour use that place’s time zone beside Universal Time.

## Scripts

```bash
npm install
npm test
npm run dev
npm run build
```

The production build is the `dist/` folder, ready for Cloudflare Pages or a Workers static-assets deploy (`wrangler.jsonc`, intended host `planetwatch.lukedw09.com`).

## What you see

The top-left menu lists all seven planets with a weather plaque for your location, altitude above the horizon, and whether the planet is naked-eye, binocular, telescope, or too near the Sun. The center stage is a live 3D planet with solar phase, axial tilt, Jupiter’s Great Red Spot and Galilean moons (including shadow transits), and Saturn’s rings at the true sub-Earth tilt. A compact **View** pill on the time controls opens the sky orientation menu: **Sky (Zenith up)** (the default) or **Celestial North Up**. Below those frames, a **Roll** slider (−180° to +180°) and a **Mirror** toggle match any focuser or diagonal; **Reset** returns roll to 0° and turns Mirror off, and **180°** flips the disk in one tap. The globe and the compass ring share that orientation. The closed pill always reads **View**. Orbit, view, and data panels sit around it, with the same time controls as MoonWatch. The orbit panel is a top-down ecliptic view: Earth and the selected planet follow true ellipses with the Sun at the focus, and a small 180° cone on Earth marks the observer’s above-horizon half of the sky. Double-clicking the blue Earth dot opens a live Earth globe from space, with ecliptic north up and the real axial tilt so the local season is visible. The telescope View pill is hidden on that screen. Earth is not listed in the menu, and a fresh reload returns to a normal planet.
