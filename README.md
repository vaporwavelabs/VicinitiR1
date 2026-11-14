# Viciniti

Group motorcycle ride PWA: meet up, follow the leader, nobody left behind.
Live at https://viciniti.vercel.app

This repo is the app's source. It is a static site with no build step, and Vercel
deploys it from `main` on every push.

## Layout

| Path | What it is |
|---|---|
| `index.html` | All screens' markup, plus the stylesheet and script tags |
| `css/app.css` | Original app styles |
| `css/ui2.css` | Map-first redesign styles (bottom sheet, right rail) |
| `js/offline-map.js` | Map module (MapLibre + PMTiles offline maps, map themes incl. `mono`) |
| `js/nav.js` | Routing and place search (OSRM, Nominatim) |
| `js/voice.js`, `js/voice-tts.js`, `js/westcoast.js` | Sounds, spoken alerts and voice styles |
| `js/gauges.js` | Speedometer skins |
| `js/app.js` | The app: auth, rides, lobby, live ride, roll call, SOS (Supabase backend) |
| `js/ui2.js` | Map-first shell layered on the app through `window.__V` |
| `js/search.js`, `css/search.css` | Magnifying-glass search and the directions banner. Nearby gas and places come from OpenStreetMap via the Overpass API (with public mirrors as fallback), typed search from Photon with Nominatim as fallback |
| `js/flyer.js`, `css/flyer.css` | Flyer maker: the rider's own photo with the ride details drawn over it (three layouts), share and save |
| `js/group.js`, `css/group.css` | Group chat for every rider, quick alerts with a banner for the others, and joined riders drawn on the map before the ride rolls |
| `js/radial.js`, `css/radial.css` | Roll call's 3D radial view: riders plotted by bearing and distance around the meet spot |
| `js/layers.js`, `css/layers.css` | LAYERS button on the rail: rider trails, group-spread ring, fuel range ring, hazard pins, Caltrans closures + CHP incidents, wildfire perimeters, no-signal zones, with spoken warnings |
| `api/hazards.js` | Serverless function behind the road layers: Caltrans lane closures, CHP incidents and NIFC fire perimeters for a map area, as one GeoJSON |
| `js/sb-fallback.js` | Loads the sign-in library from a second CDN if the first one is unreachable |
| `api/invite.js` | Serverless function behind invite links (`/i/CODE`): link preview card and a tappable flyer page |
| `speedometer/` | Standalone speedometer app linked from the home sheet (still in its packed form) |
| `flyer.jpg` | Invite flyer artwork used by the invite page |
| `sw.js` | Service worker (offline shell cache, push notifications) |
| `wb*.bin`, `fx*.bin`, `l*.bin` | Images stored in pieces; the app fetches and joins them |
| `tests/` | Playwright checks |

`offline-map.js`, `nav.js`, `gauges.js` and the voice files are minified; that is how they
were recovered from the live site. `app.js`, `ui2.js` and the CSS are readable.

## Run locally

```
npm start        # http://localhost:8080
```

Tap **DEMO** on the welcome screen for a simulated group ride with no account.

## Test

```
npm install
npm test
```

`npm test` serves the files from disk, so no server is needed. `npm run test:live` walks through
the deployed site (54 checks: sign-in screens, sheet, rail, Just Ride, demo ride, phone sizes,
offline). Pass another URL to test a preview: `node tests/full.js https://…/`. They need network access to
`unpkg.com` (MapLibre) and `tiles.openfreemap.org` (map tiles). Screenshots land in `tests/shots/`.

## Deploy

Push to `main`. When you change any file under `css/` or `js/`, bump the cache name
(`viciniti-shell-vN`) in `sw.js` so installed copies pick up the update.
