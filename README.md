# PlanetWatch

Live views of Mercury, Venus, Mars, Jupiter, Saturn, Uranus, and Neptune from your location. A sister app to [MoonWatch](https://github.com/Lukedw09/Moon).

PlanetWatch is a static site. Positions, phases, Jupiter’s moons, and Saturn’s ring tilt are computed in the browser with [astronomy-engine](https://github.com/cosinekitty/astronomy). The globes use equirectangular maps from [Solar System Scope](https://www.solarsystemscope.com/textures/) (CC BY 4.0), based on NASA imagery, with NASA/USGS MOLA relief on Mars and crater relief shaded from the MESSENGER mosaic on Mercury. A procedural texture shows immediately if a map is still loading. Current cloud cover and temperature come from [Open-Meteo](https://open-meteo.com/) when the network allows.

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

The top-left menu lists all seven planets with a weather plaque for your location, altitude above the horizon, and whether the planet is naked-eye, binocular, telescope, or too near the Sun. The center stage is a live 3D planet with solar phase, axial tilt, Jupiter’s Great Red Spot and Galilean moons (including shadow transits), and Saturn’s rings at the true sub-Earth tilt. Orbit, view, and data panels sit around it, with the same time controls as MoonWatch.
