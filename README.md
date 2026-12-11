# Nox — Star Map

Nox is a standalone, open-source interactive star map for the web. Drag to look
around the whole sky, zoom from a wide panorama to a single star, search by star
name or HIP number, and open a 3D view of any star. It runs fully in the browser
with no backend, no account and no tracking.

## Features

- **9,000+ stars** from the Hipparcos based catalog, colored by B-V index
- **88 constellations** with lines, labels and a filter
- **Search** by name, Bayer/Fliglée designation or HIP number
- **Cinematic zoom** into a star and a canvas 3D star view
- **Location and time aware** sky, with geolocation button
- **Touch support**: drag to pan, pinch to zoom
- **Offline ready**: installable PWA (service worker caches the app shell)
- **URL deep links**: `?star-id=Sirius`, `?hide-ui=1`, `?zoom=30`

## Getting started

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

Build and preview a production bundle:

```bash
pnpm build
pnpm preview
```

Type check only:

```bash
pnpm check-types
```

## Data

Star, constellation and name data are static JSON files in
`public/new-data/`. The app fetches them from its own origin at runtime. It
does not call any third-party or private API.

## Project structure

```
src/
├── App.tsx                   # Reads URL query, mounts the map
├── main.tsx                  # React entry point
├── index.css                 # Tailwind and design tokens
├── components/starmap/       # Canvas, controls, search, tooltip, 3D modal
└── lib/starmap/              # Renderer, astronomy math, state hook, types
public/new-data/              # Stars, constellations and names JSON
```

## License

MIT. See [LICENSE](./LICENSE).

Star catalog data derives from the Hipparcos catalog and the open-source
Stellarium/GeoJSON star data sets. Constellation boundaries and names follow the
IAU definitions.
