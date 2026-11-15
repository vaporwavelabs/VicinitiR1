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
| `js/piper.js`, `audio/` | Voice pack: recorded Piper announcements in Filipino (default), Spanish and English, one priority queue for every spoken line (an SOS is never talked over), language and mute settings (mute and VOICE off never silence SOS, medical, rider down or the crash-detection countdown), clips saved for offline, and optional English packs (Gen Z in `audio/genz/`, G-Thang in `audio/gthang/` with an 18+ switch) that never replace the emergency voice. See `audio/README.md` |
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

## Overwatch (reliability)

`js/overwatch.js` loads before the app and supervises the systems a group ride depends on. Each has a health check, a
backup and a way back; incidents are logged on the phone and shown in Settings → OVERWATCH, and a status chip on the map
says what is degraded.

| System | Check | Backup / recovery |
|---|---|---|
| GPS | asks for a fix when the stream is quiet | rough network fix; stream restart; dead reckoning for 30 s (tunnels); standing still is not an alarm |
| Accuracy | Kalman filter weighted by each fix's accuracy | wild fixes barely move the track; accuracy halo when worse than 12 m |
| Sharing | one upload at a time, 10 s limit, round-trip time | newest position only waits; back-off 1–30 s; sent the moment signal returns; slower links get fewer uploads |
| Live link | websocket state | fetches positions, events (SOS, start, chat) and ride status every 6 s; events de-duplicated; catch-up on wake |
| Map | tile failures (4 in a row, or 8 of the last 10) | ~1,200 viewed tiles kept on the phone; backup street map (Esri) until the tile server answers again |

The app asks for the phone's position as soon as it opens (before sign-in), so the map, meet distance and check-in have
one from the start. `npm run test:overwatch` runs the failure scenarios (signal drop, latency, server errors, live link
down, wake-up, GPS lost, tile server down, offline tiles).

Satellite: LAYERS → SATELLITE uses Esri World Imagery (credited on the map, never saved for offline). Before a
commercial launch, register a free ArcGIS Location Platform account and confirm the terms, or swap `SAT.url` in
`js/layers.js` for a keyed provider.

## SOS and the 911 slide

During a ride the black bar has an SOS switch (`js/sos.js`, `css/sos.css`). Switching it on opens the SOS menu:
slide to call 911, and under it I'M LOST, WAIT FOR ME, MECHANICAL ISSUE and CALL EMERGENCY CONTACT.

- The slide alerts every rider (an `sos` ride event with `payload.call911`), shows a card with the caller's name, phone
  number and GPS position to read to the dispatcher, and asks the phone to dial 911 (`tel:911`).
- A web page cannot hand data to a 911 centre. The call itself carries the number and location through the phone
  network; the card can also write the same details into a text to 911 (`sms:911`), where that service exists.
- The rider's own phone number is kept in `localStorage` (`myPhone`) on that phone only.
- In a practice run or the demo nothing is sent and 911 is not dialled.
- `Sos.out(href)` is the only place that leaves the app for the dialler or messages app; tests replace it.

## Trip summary and arrival

Every navigation the rider starts shows a summary first (`Search.preview`): time, distance, arrival time, the route on
the map and the ride's plan. At roll-out the whole ride is shown (`Search.trip`); START begins turn-by-turn to the first
stop, and each stop reached offers the next leg. On arrival the voice says "You have arrived at your destination" and
checkered flags wave over a finish line. Turn prompts: "Prepare to turn left…" at 500 feet, "Turn left now." at the turn
(`js/nav.js`).

The turn banner draws each maneuver as a bold block arrow and words it as the action in small type over the street name in
large type ("LEFT TURN ON" / "OLYMPIC PARKWAY"). Both come from `js/navicon.js` (`NavUI.icon(step)`, `NavUI.parts(step)`);
`NavUI.KEYS` lists the whole set. The spoken prompts use the same words (`NavUI.say`): "In half a mile, left turn on
Olympic Parkway.", "Prepare for a left turn on Olympic Parkway." at 500 feet, "Left turn now." at the turn. `js/nav.js`
decides when to speak.

## One voice

The rider hears the voice they chose and no other, street names included (`js/piper.js`, "ONE VOICE").

- **G-Thang, Gen Z**: the pack's recordings, and every other line (street names, rider names, numbers, the standard
  announcements) made in the same voice by the speech service `api/tts.py`. Lines are fetched ahead of each turn and
  kept on the phone (`viciniti-tts-v1`), so they play at once and again later with no signal.
- **Phone voice**: the phone's own voice says everything. Needs no signal.
- **Standard**: the recorded lines in the rider's language; the phone voice for what has no recording.
- **Always the standard emergency recording**: SOS, medical, rider down and the crash countdown. An emergency never
  waits on a voice being fetched.
- With no signal and a line never heard before, a model voice stays quiet rather than let another voice speak; a turn
  is the exception and falls back to the phone voice.

`api/tts.py` is a Python function (`requirements.txt`: `sherpa-onnx`) that carries the two voice models in
`api/_tts/` (en_US-norman-medium, en_US-kusal-medium, about 63 MB each; `vercel.json` bundles them). It answers
`GET /api/tts?v=norman|kusal&t=<text>` with a WAV, level-matched to the recorded packs, cacheable for good. To add a
voice: put its model and tokens in `api/_tts/`, add it to `VOICES` in `api/tts.py`, and give the pack a `model` in
`PACKS` (`js/piper.js`). Street names are spelled out for speech by `NavUI.speakName` (`js/navicon.js`).

## Voice pack

`viciniti_piper_multilang.py` makes 64 clips per language. Copy its `viciniti_audio/<language>/*.mp3` into
`audio/<language>/` and run `npm run check:voice`. A clip that is not there yet is spoken by the phone voice instead.
`npm run test:voice` checks the player (needs `ffmpeg` to make test beeps).
The optional English packs live in `audio/genz/` (124 clips) and `audio/gthang/` (85 clips, 16 of them 18+ only), each with a `manifest.json` made by `viciniti_piper_packs.py`.
Riders choose it under Settings → VOICE PACK.

## Deploy

Push to `main`. When you change any file under `css/` or `js/`, bump the cache name
(`viciniti-shell-vN`) in `sw.js` so installed copies pick up the update.
