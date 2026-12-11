# Open Star Map

Open Star Map is a free, open-source interactive star map for the web. Drag to
look around the whole sky, zoom from a wide panorama to a single star, search by
star name or HIP number, and share a link to any star. It runs fully in the
browser with no backend, no account and no tracking.

## Features

- **5,044 stars** down to magnitude 6, colored by B-V index
- **88 constellations** with lines, labels and a filter
- **Search** by name, designation or HIP number
- **Hover a star** to see a quick info card, click it for the full star view
- **Share links**: the share button on a star copies a link that opens that star
- **Cinematic zoom** into a star and a canvas 3D star view
- **Location and time aware** sky, with a geolocation button
- **Touch support**: drag to pan, pinch to zoom
- **Offline ready**: installable PWA (service worker caches the app shell)
- **URL options**: `?star-id=Sirius`, `?star-id=HIP%2032349`, `?hide-ui=1`,
  `?zoom=30`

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

## Deploy

The build output in `dist/` is static. You can host it on GitHub Pages, Netlify,
Vercel or Cloudflare Pages. For GitHub Pages, set the repository Pages source
to **GitHub Actions** and publish the `dist` folder.

## Star data

The app reads static JSON files from `public/new-data/`:

| File                        | Content                                  |
| --------------------------- | ---------------------------------------- |
| `stars.6.json`              | 5,044 stars, Hipparcos ID, mag and B-V   |
| `starnames.json`            | Star names and designations by HIP number |
| `constellations.json`       | 89 constellation records (Serpens is split) |
| `constellations.lines.json` | Constellation line segments              |

**Current source:** the data set from
[d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3-Clause). It uses
Hipparcos (ESA, 1997) positions at epoch J2000, limited to magnitude 6.

**Is it up to date?** The positions are correct for J2000, but the catalog is
from 1997 and stops at magnitude 6. If you want more or newer stars, use one of
these sources:

- [HYG Database v4.4](https://codeberg.org/astronexus/hyg) — ~119,600 stars,
  Hipparcos + Yale Bright Star + Gliese, updated 2025, CC BY-SA 4.0. Easiest
  upgrade, still keyed by HIP number.
- [AT-HYG](https://codeberg.org/astronexus/athyg) — HYG plus the full Tycho-2
  catalog, several million stars.
- [Gaia DR3](https://www.cosmos.esa.int/web/gaia/dr3) — 1.8 billion stars with
  modern positions and proper motions, ESA. Use the [Gaia Sky
  catalogs](https://gaiasky.space/resources/datasets) for prebuilt, browser
  sized subsets.
- [Stellarium](https://github.com/Stellarium/stellarium/tree/master/skycultures)
  for constellation art and sky cultures.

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

Code: MIT, see [LICENSE](./LICENSE). Star data: BSD-3-Clause, from d3-celestial
and the Hipparcos catalog.
