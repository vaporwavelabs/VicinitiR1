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
| `js/voice.js` | The chimes and alarms, and the VOICE / SOUNDS switches (it does not speak: every spoken line is `js/piper.js`) |
| `js/piper.js`, `audio/` | Voice pack: recorded Piper announcements in Spanish and English, one priority queue for every spoken line (an SOS is never talked over), language and mute settings (mute and VOICE off never silence SOS, medical, rider down or the crash-detection countdown), clips saved for offline, and optional English packs (Gen Z in `audio/genz/`, G-Thang in `audio/gthang/` with an 18+ switch) that never replace the emergency voice. See `audio/README.md` |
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

## Weather on the route, road signs, warning badges, place pins

- **Weather advisory** (`js/weather.js`): when a route is planned and while it is ridden, the forecast is checked at
  points along it for the hour each is reached (Open-Meteo, free, no key) together with US National Weather Service
  alerts. Stretches of rain, ice, snow, fog, high wind, storms, flooding or heat become an advisory with a caution for
  riders: on the trip summary (WEATHER ON YOUR ROUTE), as signs on the map, and as a flashing badge with a spoken line
  when navigation starts and again on nearing each stretch. Checked again every 30 minutes. In the lower 48 it also asks for
  NOAA's HRRR (about 3 km, hourly) and uses it where it has a value, which is better at the timing of showers and storms
  over the next 18 hours or so; anywhere else, or if HRRR cannot be had, Open-Meteo's best model alone.
- **Snapping to the route** (`snapToRoute` in `js/app.js`): while navigating, a GPS fix within a few metres of the planned
  route is moved onto it and the arrow takes the road's direction, so it does not wander off the road between buildings.
  Fixes further away are left alone, and a reroute needs three off-route fixes running. The position shared with the
  group, the trip distance and the ride log keep the real fix.
- **Road signs** (`js/signs.js`): drawn in the warning / prohibition / information styles supplied (not copies of
  them). Map icons for the group's hazard pins, closures, CHP incidents and the weather.
- **Warning badge**: the yellow-and-navy striped badge flashes three times and stays a few seconds for hazards ahead,
  closures, incidents and the weather (✕ puts it away).
- **Place pins**: search results and your Home / Work / saved places are black map pins with a symbol (house,
  briefcase, cafe, gym, hospital, airport…); tapping a saved place gives directions there.

## Aerial view, PINK ROUTE theme, weather warning in the middle then on the left
- Camera button: bird's-eye → follow → **AERIAL** (pitch 74°, high and behind, looking far down the road; when slow or
  stopped with a route it looks along the route ahead) → orbit. `applyCam` / `aheadBearing` in `js/app.js`.
- **PINK ROUTE** theme (`marina`): sand, deep blue sea, slate 3D buildings, asphalt roads, a wide pink route.
- Weather warnings (`Signs.flash(…, { stay: true })`): middle of the screen for 6 s, then a pulsing sign on the left
  edge until it is opened and GOT IT is pressed; several can wait there. The follow-up is the weather's own second
  warning on nearing the stretch.

## Map detail: land and roads
- `js/detail.js` adds 12 layers from the tiles already loaded (no extra data), tinted from each theme's own colours:
  land (woods, sand, rock, farmland, wetland, ice; residential, retail, industrial, schools, hospitals, pitches,
  cemeteries; runways), roads (edges on bigger roads, bridge rails, faded dashed tunnels, one-way arrows from zoom 15.5,
  railways, piers) and names (lakes, rivers, parks). Settings › EXTRA MAP DETAIL turns it off. Tests: `tests/detail.js`.

## Staging areas and roll call by team
- **Staging areas** (`js/staging.js`, `css/staging.css`, `db/2026-11-21-staging.sql`: `rides.staging`, applied 2026-11-21):
  the host taps MARK STAGING AREAS (Create ride, or the lobby), picks who parks there (ALL RIDERS or a team) and draws
  round the area with a finger or taps its corners. Areas are shaded in the team's colour with its name. Riders see
  them on the map and get YOUR STAGING AREA · GO in the lobby (their team's, else the one for everyone).
- **Roll call by team** (`renderRollcall` in `js/app.js`): riders are listed under their team with a count. A team's lead
  gets CHECK IN on their own riders and ALL HERE; the main leaders see every team's numbers at the top and can check in
  anyone. A check-in for someone else travels as `roll_call_response` with `payload.for` and is honoured only from that
  rider's team lead or a main leader.
- Tests: `tests/staging.js`.

## Detailed 3D: hill shading, sky, sunlit buildings, 3D ground
- `js/terrain.js`, on top of MapLibre in every theme: shaded relief on the ground (hidden over the satellite photo), a
  sky with horizon haze tinted to the theme, one sun on the 3D buildings. On by default (Settings › HILL SHADING, SKY
  AND SUNLIT BUILDINGS). Elevation: Mapzen Terrarium tiles on AWS Open Data, credited on the map.
- **3D GROUND (BETA)**, off by default: in the 3D view the ground itself rises. Safety net: if frames come more than
  1/6 s apart for several seconds it switches itself off for the session (shading stays). Markers never dim behind hills.
- PASTEL COAST theme (cyan water, cream land, pale blue see-through buildings, yellow roads) in `js/offline-map.js`.
- Tests: `tests/terrain.js`.

## Auto full screen
- After 10 seconds on screen (on the map, signed in, not typing) the app takes the whole screen on the next touch
  (browsers only allow it straight after a touch). While navigating, or in a group ride under way, it takes it
  on the tap that starts it (`js/fullscreen.js`, `css/fullscreen.css`). A tap on the map shows **EXIT FULL SCREEN** for a
  few seconds; it gives the browser its bar back until the next ride or navigation (so does the phone's back gesture).
  When navigation ends and no group ride is on, the screen is given back by itself. Settings › AUTO FULL SCREEN turns it off.
- Behind the map the page is black: Chrome on iPhone keeps pages out of the strips beside the notch and home bar when
  the phone is sideways and paints them in the page background, which was light gray (the bars riders saw).
- **iPhone**: no browser there lets a page go full screen. Opened from the home screen (Share › Add to Home Screen) the app
  has no address bar at all (`manifest.webmanifest`: standalone); the app says so once, the first time it would go full screen.
- Tests: `tests/fullscreen.js`.

## Map views, your 4 themes, zoom guard
- **Map button** (top of the round buttons): TAP steps **SATELLITE** (the photo) → **3D** (buildings, tilted follow) →
  **SIMPLE** (flat plain map, no buildings). The button shows SAT / 3D / 2D. PRESS AND HOLD opens a ring around it with
  your **4 map themes** and ⚙ MORE (the full overlay options). Themes colour roads and labels in every view, the photo
  included (`js/mapview.js`, `css/mapview.css`).
- **Settings › MAP THEMES · YOUR 4** picks which 4 themes are in the ring (default White 3D, Daylight, Holo, Night vision;
  also Thermal, Night ops, Amber, Standard, Color-safe, Mono). Kept on the phone (`hudPick`, `mapView`).
- **Zoom guard** (`js/zoomguard.js`, `css/zoomguard.css`): iPhone ignores "no zoom", so a double tap or a pinch on the
  buttons zoomed the whole app and the map took the pinch back. Now double-tap zoom is off, a pinch outside the map does
  not zoom the page, every text box is 16 px or more, and a safety net puts a zoomed page back by itself (or with the
  RESET VIEW button that shows inside the zoomed view). While zoomed, a pinch is let through so it can be pinched back.
- Tests: `tests/mapview.js`.

## Weather warnings: where, once, GOT IT
- Each advisory names the area: the town (and road) nearest the stretch from Photon's reverse lookup ("near Otay Ranch
  (Olympic Parkway)", "between Alpine and Pine Valley"), or a National Weather Service alert's own area ("in San Diego
  County Valleys"). Shown on the trip summary, the badge, the map pin and in the spoken line.
- Each stretch warns ONCE: it is known by its kind and where it begins (an alert by its id), and remembered on the phone
  for 12 hours (`viciniti-wx-seen`), so a reroute, the half-hourly re-check or a restart does not repeat it.
- Weather badges stay on screen until **GOT IT** (`Signs.flash(…, { stay: true })`); a second one waits its turn. Road
  hazard badges also carry GOT IT and still go by themselves.

## Profile picture in the menu
- The profile picture is in the menu's top right corner and shows only while the menu is pulled up (home and ride
  menus; sideways too). In a ride the SOS slider keeps the header's right end, so the strip above it grows and the
  picture sits there. The PROFILE buttons on the home menu and the ride menu are gone.

## Search: keywords, every kind of place, map view
- **Typed search** finds a place by any word in its name, not only the first ("elementary" or "school" lists Veterans
  Elementary School), and by part of a word on SEARCH ("elem"). It asks Photon near you (inside a box around you), Photon
  everywhere (cities, far addresses), and on SEARCH also Nominatim near you (understands kinds: "school", "pharmacy") and
  Overpass (every nearby place whose name contains all the words). Results with every word in the name come first,
  nearest first; same-named places on the far side of the world are dropped when there are local ones.
- **POI kinds** (food, coffee, markets, moto shops, restrooms, viewpoints, lodging, parking, charging, hospital, ATM) and
  **CUSTOM** no longer wait on Overpass alone (often busy or down, which is why only GAS worked): Nominatim by kind and
  Photon by name answer at the same time, merged as they arrive.
- **Map view**: every result is a pin and the map moves to show them below the list (the list keeps to the top part of
  the screen). MAP folds the list away; tapping a pin shows that place with GO; LIST brings the list back. Tapping a
  result shows it on the map; GO starts directions.
- Tests: `tests/search.js` (keywords, map view, POI with Overpass down).

## Ride invites (riders you follow)
When a rider you follow sets up a new ride, you hear about it and can answer GOING, MAYBE or CAN'T MAKE IT.
- **Database** (`db/2026-11-18-ride-invites.sql`, applied 2026-11-18): `rides.tell_followers` (on unless the host
  unticks *Tell riders who follow me* in Create ride › more), `ride_invites` (one row per follower per ride, readable only
  by that follower), the `rides_invite_followers` trigger, and two functions: `my_invites()` and `answer_invite(ride, answer)`.
  GOING or MAYBE puts you on the ride with that RSVP; CAN'T MAKE IT sets it to cancelled. MAYBE is a new RSVP value.
- **Push**: the trigger calls the `push` Edge Function with `invite_ride`; followers who have not answered get
  "New ride from <host>" and the notification opens `/?invites=1` (MY RIDES).
- **App** (`js/invites.js`, `css/invites.css`): fetched after sign-in, every 3 minutes, when the app comes back and when
  MY RIDES opens. A pill on the home map (NEW RIDE · HOST › ANSWER) and a count on the MY RIDES button show what waits;
  the cards sit at the top of MY RIDES. Answering tells the ride ("I'm in 👍", "Maybe…", or can't make it), so the host hears it.
- Tests: `tests/invites.js` (and a check in `tests/create.js` for the tick box).

## Phone held sideways (ride view)

`css/landscape.css`, `js/orb.js`. Search at the top left, the directions at the top centre, the map buttons in a row at
the top right (layers, 3D, orientation; chat under them in a group ride). No bar and no picture button: the
**ride circle** sits in the bottom right corner and the time and distance left sit on one line at the bottom centre
("4 MIN · 0.7 MI · 1:00 PM").

- **Tap the circle** for the next view: SPEED (and the line just ridden), COMPASS (heading), LEADER (an arrow to the
  leader and how far), GROUP RADIUS (the riders inside it, the leader in orange). LEADER and RADIUS only in a group
  ride. The view is kept on the phone (`orbMode`).
- **Swipe the circle** to open the menu as a side panel (PROFILE, SOS switch, everything else); HIDE closes it. While the
  SOS menu is up the tab with the SOS switch shows so it can be turned off.

## Your places (search)

Opening search with nothing typed lists **Home**, **Work**, your saved places and **Recent** (the last 8 places you
headed for). SET (or EDIT) Home and Work searches an address; the star on any result saves it; ✕ removes a saved one.
Kept on the phone (`srPlaces`) and with the rider's account (`user_metadata.places`).

## Profile card

The rider's profile is a card (`js/profile.js`, `css/profile.css`): a colour cover with the social links and the
**distance logged** on it, the picture in a white ring over its lower edge, then a two-page carousel (swipe, or tap the
dots): **1** name with the verified mark, @username, bio, affiliation (and following / followers once the database
script is run); **2** the **ride log** (the newest four rides as little maps with their dates) and **accolades**. Under
the pages: the pill (EDIT on your own card, FOLLOW on another rider's).

- **The form is hidden until EDIT.** EDIT shows it and SAVE under the card (the card redraws as you type); CANCEL or
  SAVE goes back to the card. Crash detection stays visible (it acts at once). The SOS shortcuts open the form at the
  field they need.
- **Distance logged** is every real ride that ended in the app on this phone, group or solo (never a practice run),
  plus the rides from before the log existed (solo rides and group-ride history), in miles or km as set. Each ride
  is kept in `localStorage.rideLog` (when, how far, name, whether you led, and a thinned line for the newest 12).
  The totals also go with your account (`user_metadata.stats`), so a new phone starts from them; the ride log itself
  stays on the phone it was ridden with.
- **Accolades** come from the totals: First Ride, Pack Leader, 100 Miles, 10 Rides, Century Ride (one ride of 100+
  miles), 1,000 Miles, 50 Rides, 5,000 Miles. Earned ones are gold, the next ones grey.
- **Another rider's card** opens over the screen when you tap their picture in a rider list (`data-card="<id>"`).
  Their distance and accolades show once the database script is run (the ride log is never shared).
- **Follow**: riders you have shared a ride with. Your card lists who follows you and who you follow.
- **Social links are usernames only**; the address is built in the app for Instagram, X and Facebook. Everything a
  rider types is shown as text.
- **Verified** is a column only the owner can set (SQL editor: `update public.profiles set verified = true where handle = '…';`).
  The mark also shows next to the affiliation.

It needs `db/2026-11-16-profile-card.sql` (card columns and distance totals on `profiles`, the `follows` table with
its rules, and the `rider_card` / `rider_follows` functions, which never return the emergency contact or the medical
notes). **Until that script is run** the card still works: username, bio, affiliation, links and cover are kept with
the rider's own account (only they see them), and FOLLOW and the counts stay hidden. `tests/profile.js` covers both.

## Tracking through gaps: no signal, no GPS

**No signal (GPS still works).** GPS needs no phone signal, so the rider's own marker keeps moving. What used to be lost
was the path: only the newest position was sent when the signal came back. Now (`js/overwatch.js`) every position that
cannot be sent is kept on the phone (one every 30 m or 20 s, 280 at most, the last 2 hours, kept through a reload) and
goes up with the first position that gets through, in `positions.trail` (`db/2026-11-23-gap-trail.sql`). The rest of
the group sees it as a dashed amber line (`js/track.js`) for 30 minutes and is told once: "Marcus is back in signal".
Hiding your position drops a kept path and clears the one on the server. Settings → OVERWATCH shows how many points
are waiting.

**A silent rider.** The pin already says "3m ago". When that rider was riding the ride's route (within 80 m of it, at
8 mph or more), a faint second pin shows where they would be by now at the speed they had: `?` · NAME · LIKELY HERE,
following the route round bends, for up to 10 minutes. It is a guess and is drawn as one; falling behind, roll call
and alerts never use it.

**No GPS (tunnel, parking structure).** The rider's own marker is estimated:
- on a route (navigating, or the ride's shared route): along the road, round the bends, at the last speed, up to 2 min;
- no route: straight on for 30 s; where the phone reports a compass, turns it feels bend the path (up to 60 s).

The marker is dimmed, the circle around it grows with the distance guessed, and the chip says `GPS LOST · ESTIMATING
ALONG ROUTE (12 s)`, then `LAST ESTIMATE … AGO` when it stops guessing. An estimate is only drawn: it is never sent to
the group and never counts for check-in, falling behind or crash detection.

Limits (a web app, especially on iPhone): no tracking with the screen locked, no phone-to-phone link, and an estimate
is only as good as the last speed. Test: `node tests/track.js`.

## Positioning help: the group's path, the road, confirm where you are, diagnostics (2026-11-23)

Taken from a review of offline vehicle-localisation practice (map matching, user-assisted calibration, SQUISH), kept
to what a web app on a phone can do. `js/locate.js`, with the estimator in `js/overwatch.js`.

- **The group's path.** Every position every rider on the ride reports is pooled on each phone into the path that
  rider actually rode (live positions and the paths sent after a gap in signal). A rider who loses GPS is moved along
  the path the riders ahead really took, even where no route was planned; the LIKELY HERE pin of a silent rider uses
  it too. It lasts for the ride, lives on the phones of that ride, and is not stored on a server.
- **The road from the map.** With no route and nobody ahead, the road is read from the map's own road lines and
  followed, straight on through junctions, for up to 90 s.
- **How sure.** `high` on a route or the group's path, `med` along a road or by compass, `low` straight on after 15 s or
  past the time limit. Order of what is followed: route, group's path, road, compass, straight on.
- **Confirm where you are.** On `low` the app asks (NOT SURE WHERE YOU ARE · TAP TO CONFIRM, at most once a minute).
  The map opens flat with a cross; I'M HERE takes the spot, pulls it onto the nearest road or group path within 80 m
  and starts the estimate again from there. While moving, the spot counts as where the rider was one second earlier
  (people tap after they pass it). A confirmed spot is only drawn, never sent.
- **The trail keeps its shape.** The no-signal trail is cut to 200 points by SQUISH: the point that matters least to
  the shape and timing goes first, so straights thin out and bends stay.
- **Diagnostics.** Settings › RECORD POSITION DIAGNOSTICS keeps raw fixes, estimates and confirmations on the phone
  (6,000 entries, no name, account or ride); SAVE DIAGNOSTICS FILE shares or downloads it. `node tests/replay.js
  file.json` withholds stretches of its fixes and reports how far the estimate was from them.

- **Diagnostics panel.** Menu › DIAGNOSTICS (the same switch as in Settings) puts a panel on the map comparing GPS
  (latitude, longitude, accuracy), MAP (where the app draws the rider, and how far from GPS) and DATABASE (the rider's
  own stored position read back: metres off and age. In a group ride it is the copy the group sees; when navigating
  or riding solo the phone saves its own latest GPS fix to `diag_positions` every 5 s, one row only that rider can
  read, deleted when diagnostics is switched off; `db/2026-11-23-diag-positions.sql`). CONFIRM marks the moment as checked
  by the rider; the panel shows CONFIRMED or NOT CONFIRMED (it lapses after 50 m or 60 s). Every 5 s the comparison
  is added to the diagnostics log (`m`), with database reads (`d`) and confirmations (`k`).

- **The positioning database** (`Locate.kb`, `db/2026-11-23-loc-reports.sql`). While DIAGNOSTICS is on, the phone adds
  anonymous reports to `loc_reports`: a map square about 110 m across (3 decimals) and what happened there (`ok`, `weak`
  worse than 40 m, `lost`, `confirm` with the map-to-GPS distance). No rider, no ride, no exact position, the hour
  only; one of a kind per square per 10 minutes; kept on the phone with no signal and sent later. Every signed-in
  rider's phone reads the totals around it (`loc_cells`, cached for offline). Where 3 or more reports are poor or lost
  and they are a third or more of the reports (neighbouring squares counted), the app checks for a stalled GPS sooner,
  trusts an estimate along a road or route half as long again, and says so once on the way in. The panel's AREA line
  shows the totals. The rows cannot be read by anyone; only the totals, and only when signed in.

- **What the first real recording showed (2026-11-23, iPhone, 300 fixes).** GPS itself was excellent (median accuracy
  2 m, 91% of fixes 10 m or better) and was never lost. The one 83 s gap was the app being stopped (screen locked or
  in the background), with nothing recorded and no estimate drawn; on waking, the app asked "not sure where you are"
  0.2 s before the GPS answered. Replaying stretches of the ride with their fixes withheld: riding steadily, following
  the map's road was 63 m out (median) after 65 s where straight-on was 241 m; but lost while pulling away from a stop
  the estimate was 320 m out in 30 s whatever it followed, with the truth outside the circle 28 times in 30. Changes
  made from it: the screen is kept on (js/awake.js); a phone that has just woken is given 8 s before GPS is called
  lost, and the question waits 4 s; the estimate now knows when speed was changing (`O.accelOf`): the circle grows by
  10 m/s, confidence drops a step, and hard braking is taken as stopping. On the same stretch the truth is now inside
  the circle 25 times in 30. An unexpected stop after the GPS goes cannot be foreseen; the circle is what covers it.
  Recordings are the rider's and are not kept in this repository.

- **Continuous calibration** (`Locate.cal`, `db/2026-11-23-loc-calib.sql`). With DIAGNOSTICS on and good GPS, every
  10 s the app takes where the rider was 15, 30 and 60 s ago, works out where it would have put them by now had the
  GPS gone then, and measures the distance to the real fix. On the phone the samples scale the uncertainty circle per
  way of estimating so the truth is inside 9 times in 10 (20 samples needed; between half and 3 times the built-in
  size). The samples (mode, steady or not, age, metres out, circle, speed: no place, rider or ride) go to `loc_calib`;
  `loc_calib_stats()` gives every phone the pooled figure to use until it has its own. The log now survives a reload
  (20,000 entries). The panel has a CALIBRATION line and the note counts SELF-TESTS.

Not built, on purpose: wheel-speed and gyro-bias filters, a routing graph on the phone, particle filters. They need
the bike's own sensors or a native app. Test: `node tests/locate.js`.

## One ride session at a time; issues found in the logs (2026-11-26)

- **One session.** A rider is in one thing at once: a solo ride, or one group ride. Joining (code, link, public ride,
  invite, MY RIDES) or starting JUST RIDE first ends what is on (`endSessionFor` in `js/app.js`): a solo ride under way
  is ended and saved after the rider says yes; a rider in a group ride under way is asked and leaves it; the leader of
  a ride under way is told to end it first; a lobby of a ride not yet started is just closed (still signed up). The
  server enforces it for rides under way (`join_ride`, `join_public`, `db/2026-11-26-one-ride-session.sql`).
  v135: the JOIN WITH CODE button and CREATE RIDE now ask before the server is touched (they used to join, or make the
  ride, first and ask afterwards).
  Test: `node tests/session.js`.
- **Joining is always the rider's own act (v136).** The server only adds a rider through their own call (`join_ride`,
  `join_public`, `answer_invite` going/maybe; the host of their own ride); nobody can add someone else. Opening an
  invite link while signed in used to join at once; it now asks "Join “ride” with host?" first (`askJoin`).
  Test: `node tests/session.js`.
- **Positions after leaving.** A phone kept sending its position to a ride the rider had left, which the server refused
  (35 times in two hours). Leaving now takes the position down first, then marks the rider gone, and nothing is sent
  to a ride the rider has left.
- **Flyer could never be saved.** `rides.flyer` and the `flyers` photo bucket did not exist
  (`db/2026-11-26-ride-flyer.sql`). The invite page still reads the ride through `ride_preview`, which does not return
  the flyer yet.
- **Background fetching.** With the live link down, a phone in the background kept fetching the ride about once a
  minute for over an hour. Fetching now waits until the app is on screen (it catches up at once when it is).
- **"User already registered"** on sign-up now tells the rider to log in instead of showing the raw message.
- **Turn on location.** When location is refused, a sheet comes up by itself (once; the red chip brings it back) with why it matters, the exact steps for this phone (iPhone home-screen app, iPhone Safari, iPhone Chrome, Android), TRY AGAIN and NOT NOW, and it closes by itself when location comes back. No phone lets a website open its Settings app, so the steps are the way there.

## The app's address (2026-11-24)

The app is at **https://ridanza.vercel.app**. The old address, viciniti.vercel.app, still serves the same app (both are
domains of the one Vercel project), so links and home-screen icons made before keep working. Invite links, share
cards and the page's preview image now use the Ridanza address. A browser treats the two addresses as different
sites: a rider signed in on one is not signed in on the other. In Supabase › Authentication › URL Configuration the
Site URL and Redirect URLs should list the Ridanza address, or emailed sign-in links go to the old one.

## Live link repairs itself (2026-11-23)

LIVE LINK DOWN was showing for a rider whose ride had been entered by a path that never opened the live subscription
(the server log showed the phone's socket connecting with "no active subscriptions"), so it could not come back by
itself. Now, when the link is not joined for 20 s (then every 30 s) the app builds the subscription again from scratch
with the rider's current sign-in (`__V.resubscribe`, watched in `js/overwatch.js`); against the real service that
joins in about 4 s. Settings › OVERWATCH shows the link's state, the last error and how often it was rebuilt. The ride
always kept updating by fetching every 6 s meanwhile. With nobody else in the ride the warning is not shown.

## Ride roster on ROLL CALL (2026-11-23)

`js/roster.js`: the roll call sheet opens with the roll-out clock (counting down to the ride's time; ROLLING and the
time since once it is under way), then RIDE ROSTER: a helmet for every rider, in their team's colour under PRESENT
(checked in, inside the check-in radius, or answered the roll call) and grey under ABSENT, 12 a side then "+N". Under
that a button per team in its colour with present / total; tapping it jumps to that team in the list. With no teams
the six colours are dealt out in turn. The helmets are the owner's artwork (`helmets/*.png`, cut from the roster design
they supplied): a rider wears the one nearest their team's colour. The old ROLL CALL box is replaced by it; the rider
list underneath is unchanged. During roll call the PRESENT / ABSENT chips and the NAVIGATE button no longer sit over
the map (the roster carries the numbers). Test: `node tests/roster.js`.

## Highways by number, their signs, exit numbers, and the speed limit (2026-11-23)

- **Names** (`js/hwy.js`). A step on a numbered highway is renamed to its number and direction, as signed: "I-805
  South", "US-101 North", "CA-94 East" (the road's own name is kept in `step.road`). The direction is read from the
  signs at a ramp when they give it; otherwise from which way the route runs and the numbering rule (odd north-south,
  even east-west; a three-digit Interstate follows its last two digits). State routes break that rule now and then.
  Said as "I 8 oh 5 South", "Highway 94 East".
- **Signs.** The green turn bar shows the route's sign, drawn in code (Interstate shield, US shield, state marker) under
  its direction banner. An exit to a street shows a green EXIT tab with its number.
- **Exit numbers.** From the route service (`exits`): "EXIT 7B RIGHT ON · TELEGRAPH CANYON ROAD", said "take exit 7B
  on the right".
- **Speed limit** (`js/limit.js`). The limit of the road the rider is on, as a SPEED LIMIT sign on the left above the
  speed readout (a red ring in km/h); red when more than 5 mph over. From OpenStreetMap's `maxspeed` through Overpass,
  for the roads within a mile, kept for the last 12 areas. Roads with no limit recorded show no sign. The same data
  names the freeway by number in the heading line with no navigation running. Settings › SHOW SPEED LIMIT.

Test: `node tests/hwy.js`. Not checked against live road data from this sandbox (the route and Overpass services are
stand-ins in the tests).

## The screen stays on (2026-11-23)

`js/awake.js`: the screen is held on while navigating, while a ride is under way, and while the phone is moving
(5 mph or more, until it has been still for 2 minutes). The hold is taken again whenever the app comes back to the
screen or the phone lets go of it. Settings › KEEP SCREEN ON WHILE RIDING, MOVING OR NAVIGATING (on). Needs the Screen
Wake Lock feature (Android Chrome; iPhone from iOS 16.4); a phone in Low Power Mode can refuse, and the app says so
once. Before this the hold was only taken once, at the start of a ride, and was lost the first time the app left the
screen. Test: `node tests/awake.js`.

With diagnostics on, a DATA COLLECTED note at the bottom right of the map shows entries on the phone, reports sent
to the positioning database, any waiting for a signal and the latest item, updating by itself.

## Lighter map at speed, and battery saver

Drawing the map is what costs battery and heat, with the GPS (`js/saver.js`).

- **Lighter map at speed** (Settings, on by default): at 40 mph or more for 5 s the extra detail layers and the rising
  3D ground are dropped and very sharp screens are drawn at 2x instead of 3x; under 25 mph for 8 s it all returns.
  Roads, the route, riders, hazards, signs and labels are never touched. Label density is not changed.
- **Battery saver** (Settings, off by default): a plain map with no 3D buildings, hill shading, sky or extra detail,
  drawn at 1.5x at most. It also comes on by itself at 20% battery when not charging, and goes off when charging or
  over 25%. Only Android reports its battery to web apps; on iPhone it is the switch only.

How much battery this saves has not been measured on a phone. Test: `node tests/saver.js`.

## G-Thang rewritten, a woman's G-Thang voice, no repeated phrases (2026-11-23)

- **G-Thang** was rewritten in plain street talk with whole words (no rollin', fo', aight, dawg, no borrowed song lines):
  86 lines plus 16 for EXPLICIT LYRICS (18+), which is now strong language only, no violence. The lines are in
  `tools/gthang_pack.py`, which records them. Each clip is transcribed back by a speech recogniser (Whisper tiny.en);
  a take that is not heard word for word is recorded again (up to 6 takes), and lines that never came out clear were
  reworded. All 204 clips pass. The recogniser is a stand-in for a listener, not a guarantee.
- **G-THANG · HER**: the same lines in a woman's voice (`audio/gthangf/`, the model Carrie uses), with its own 18+ switch.
- **No repeats**: the player keeps a log of the last 4 pack lines said (`Piper.phrases`) and never picks one of them, nor
  a line that shares a sentence with them, in any voice pack. If nothing new fits, the plain instruction is said.
- **Filipino was taken out**: no button, no recordings (`audio/filipino/` deleted); a phone that had it goes to English.
  Its speech model is still in `api/_tts2/` but nothing asks for it.

Test: `node tests/norepeat.js`. The audio cache name went to `viciniti-audio-v4` so phones fetch the new clips.

## Security (phase 1, applied 2026-11-21)
- `db/2026-11-21-security-phase1.sql`. Emergency contact and medical notes live in `profile_private` (own row only);
  leaders, and the ride during a rider's SOS, read them through `sos_info(ride, user)`. Old apps writing them to
  `profiles` are diverted by a trigger.
- Public rides: signed-out visitors get a count and names only (`rides_teaser`, position coarsened to ~11 km);
  `rides_near` needs sign-in and returns no join code; public rides are joined by id (`join_public`). The rides table
  is readable only by a ride's host and members.
- Positions: readable by current members while the ride is on and for 2 hours after; purged hourly a day after a ride
  ends (`purge_old_positions`, pg_cron); `forget_my_locations()` behind Settings › DELETE MY LOCATION HISTORY.
- Permissions: no table access for signed-out visitors; secrets and join-attempt log unreachable by app users.
- Ride codes are 6 characters (spectator codes 7).
- Still open (phase 2): leaked-password protection, bot check, email confirmation with a proper sender, self-hosted
  map library, tighter content policy, rate limits on speech/hazards, database-side check-in and SOS validation,
  account deletion.

## Female voices: Carrie, Luanne, Yelena
- Three more English voices in Settings › VOICE and on the menu's voice key: **Carrie** (American, `en_US-hfc_female-medium`),
  **Luanne** (Scottish, `en_GB-alba-medium`), **Yelena** (British, `en_GB-southern_english_female-low`).
- They are "plain" voices (`plain: true` in `PACKS`, `js/piper.js`): no recordings of their own; every line is made in that
  voice by the speech service and kept on the phone. Emergencies fall back to the Standard recordings with no signal.
- **Pathfinder** (male, `en_US-ryan-medium`, `api/_tts5`, `api/tts5.py`): a plain voice with `style: 'tac'`; `tac()` in
  `js/piper.js` rewords the app's lines as short tactical radio calls (rider units kept; emergencies never reworded).
- Models: `api/_tts3/carrie.onnx` (function `api/tts3.py`), `api/_tts4/luanne.onnx` and `yelena.onnx` (new `api/tts4.py`).

## One voice

The rider hears the Piper voice they chose and no other, in every part of the app, until they change it
(`js/piper.js`). **The phone's own text-to-speech is never used.** The old voice styles (CYBORG, NATURAL, TITAN, NOVA,
WEST COAST) and the PHONE VOICE pack are gone: they were a different voice each time they filled in.

| Voice | Recordings | Voice model (also in the speech service) |
|---|---|---|
| Standard, Español | `audio/spanish/` | es_ES-sharvard-medium, speaker 0 (`sharvard`) |
| Standard, English | `audio/english/` | en_US-lessac-medium (`lessac`) |
| Gen Z | `audio/genz/` | en_US-kusal-medium (`kusal`) |
| G-Thang | `audio/gthang/` | en_US-norman-medium (`norman`) |

(The three Standard models were found by comparing the recordings with Piper's voices; each matches at the same level
as two halves of the recordings match each other. If `viciniti_piper_multilang.py` is changed to another voice, change
`STD_MODEL` in `js/piper.js` and the model in the service to match.)

- A line the voice has no recording of (a street name, a rider's name, a number, any other announcement) is made in
  the same voice by the speech service and kept on the phone. Standard plays its recorded line and then the name in
  the same voice; English also says turns in the banner's words, street included.
- **A voice never plays another voice's recording.** With Gen Z or G-Thang the Standard recordings are not used.
- **Emergencies are in the chosen voice too** (SOS, medical, rider down, the crash warning), plainly worded, heard
  through MUTE and the VOICE switch.
- **What every ride needs is kept on the phone** in its own store (`viciniti-tts-core-v1`, never trimmed): emergencies,
  the countdown, every turn call without a street name, the usual announcements, the crash warning (`Piper.keep`).
  Everything else that was said is in `viciniti-tts-v1` (newest 320).
- **No signal and a line never heard before:** the same thing in fewer words from that store ("Left turn now." without
  the street), or only the chime. Never a second voice. The single exception: an emergency before the chosen voice was
  ever saved on this phone plays the Standard emergency recording, because an emergency is never silent.
- **Filipino and Español** say the app's English sentences only where a translation is known (`TR` in `js/piper.js`,
  written by the assistant: have a native speaker read them over). Turns use the recorded call for the nearest
  distance, then the street. Sentences with no translation are not spoken in these two languages.
- **The choice is kept**: on the phone (`voicePack`, `voiceLang`, `voiceLevel.<pack>`), and with the rider's account
  (their own sign-in record, `user_metadata.voice`), so a new phone starts with the voice they last chose. MUTE and
  the 18+ switch stay with the phone.

The speech service is `api/tts.py` (`requirements.txt`: `sherpa-onnx`). Five models do not fit in one function
(250 MB), so there are three: `/api/tts` (norman, kusal; models in `api/_tts/`), `/api/tts2` (lessac, newstts;
`api/_tts2/`) and `/api/tts3` (sharvard; `api/_tts3/`). `tts2.py` and `tts3.py` run the same file; `vercel.json`
keeps the other functions' models out of each one. They answer `GET ?v=<model>&t=<text>` with a WAV, level-matched to
that voice's recordings, cacheable for good. To add a voice: put its model and tokens in one of those folders, add it
to `VOICES` in `api/tts.py` and to `TTS_AT` in `js/piper.js`, and give the pack a `model` in `PACKS`. Street names
are spelled out for speech by `NavUI.speakName` (`js/navicon.js`).

## Voice pack

`viciniti_piper_multilang.py` makes 64 clips per language. Copy its `viciniti_audio/<language>/*.mp3` into
`audio/<language>/` and run `npm run check:voice`. A clip that is not there yet is made in the same voice by the speech service.
`npm run test:voice` checks the player (needs `ffmpeg` to make test beeps).
The optional English packs live in `audio/genz/` (124 clips) and `audio/gthang/` (85 clips, 16 of them 18+ only), each with a `manifest.json` made by `viciniti_piper_packs.py`.
Riders choose it under Settings → VOICE.

## Error management (2026-11-26)

Investigation: a leader went grey on the map in ride V253N3. Their phone made no requests at all after 12:03 AM:
the app was closed or the phone locked (an iPhone web app cannot run in the background). Before that it was
retrying, once a minute, a position for a ride it had left, which the server refused (403).

- `js/errors.js` (`AppErrors`): catches script errors, unhandled promise failures and failed Supabase requests;
  the same problem within 10 minutes is counted, not repeated. Reports go to the `app_errors` table (kind,
  message, API path, what was done, count, app version, phone type, screen; never a position), at most 20 an hour,
  queued on the phone when offline. An expired sign-in (401) is refreshed automatically.
- Settings › OVERWATCH lists PROBLEMS CAUGHT.
- A refused position is dropped, not retried; nothing more is sent to that ride for 2 minutes.
- Going to the background sends a last position marked `app_state = background` (keepalive request); others see
  APP CLOSED OR PHONE LOCKED · N MIN AGO instead of a plain grey pin. Back on screen, an `active` position goes at once.
- The screen is kept on in the lobby too (from 1 hour before check-in).
- See reports: Supabase › Table editor › `app_errors`.

## Ride setup: full screen, auto-save, MY RIDES delete (2026-11-26)

- CREATE RIDE takes the whole screen; every tile fits without scrolling. On TEAMS & DETAILS one thing is open at a
  time (a team being edited, or the radius / notes panel, with DONE / −); other teams are one line each.
- Auto-save: the setup is kept on the phone (localStorage `rideDrafts`, up to 10) as it is filled in, when the app goes
  to the background and when the wizard is closed. MY RIDES lists it first as CONTINUE RIDE SETUP (red); tapping it
  reopens it at the first tile still missing something; the bin deletes it. Saving the ride removes it.
- MY RIDES: past (ended or cancelled) rides and solo rides have a delete button. A group ride is only hidden from this
  rider (`ride_members.hidden_at`, db/2026-11-26-hide-past-rides.sql); the ride and other riders' history stay.
- The screen stays on whenever the app is open in a ride session (lobby or under way) and the rider has not left it.

## Pull to reload (2026-11-26)

A home-screen app has no reload button, and a reload is what got a stuck GPS going. Pulling the menu up by its bar or
grip past its top stretches it; the space that opens under the buttons says PULL TO RELOAD and fills as it is pulled;
past 110 px it says RELEASE TO RELOAD (a short buzz), and letting go reloads (`UI2.reload()`). A solo ride is ended and
saved first; in a ride under way the rider is asked, and the ride opens again by itself (`reloadResume`); a ride being
set up is kept. Tested by tests/reload.js.

## Outside data: acknowledgements, smoke, cold air, chain controls, road on the route (2026-11-26)

- Settings › ACKNOWLEDGEMENTS (js/about.js): every data, software and voice source with the credit its licence asks
  for (OpenStreetMap ODbL, Open-Meteo CC BY 4.0, CAMS, Esri imagery, NWS, Caltrans, CHP, NIFC, Piper, fonts…).
- Route forecast (js/weather.js): SMOKE · BAD AIR where the US AQI is 151+ (Open-Meteo air quality, CAMS; no key), and
  COLD AIR where the air at the route's riding speed feels like 36 °F / 2 °C or colder (NWS wind chill, `Weather.chill`).
- ROAD ON YOUR ROUTE in the trip summary: active closures, chain controls and fires within about a mile of the planned
  route (fires 2 mi), from /api/hazards.
- /api/hazards adds Caltrans chain controls (R-1/R-2/R-3, mountain districts; kind `chain`) and new wildfires not
  mapped as a perimeter yet (NIFC WFIGS incident points). The map shows them as signs; riders are warned 15 km before
  chain controls ("not safe on a motorcycle").
- Live COLD AIR while riding (js/chill.js): air temperature where the rider is (Open-Meteo, every 10 min) and the
  minute-average riding speed; COLD AIR at feels-like 36 °F, COLD AIR · ICE RISK at 28 °F or air at freezing, once each
  per session; nothing below 25 km/h.
- Tests: tests/outside.js, tests/hazards-api.js.

## Route style: twisty routing, in Settings (beta, v137)

Settings has a ROUTE STYLE section: FASTEST, NO HIGHWAYS, WINDING, TWISTY; road surface (pavement only, some unpaved,
gravel friendly); avoid toll roads; avoid ferries. No screen changed. FASTEST with nothing avoided is the usual
router, untouched. Any other choice sends directions (the trip card and turn-by-turn, both through `Nav.route`) to a
motorcycle router (Valhalla); WINDING and TWISTY also try several detours and keep the curviest one worth its extra
distance. The route gets a twist score out of 200, shown in a note when the route is worked out and under the
settings. If the motorcycle router is down the usual one answers and the rider is told. A reroute mid-trip asks once.

- `js/route-core.js`: the pure logic from the R1 route planner prototype (twist score, detours, round trips, GPX,
  day splitting, offline tile lists). Only the routing parts are used so far.
- `js/route-style.js`: the settings, the motorcycle router call, and its answer turned into `Nav.route`'s shape.
- The ride-plan preview in the create wizard and the trip card's whole-ride line still use the usual router.
- The public Valhalla server is a shared fair-use service: fine for a beta, not for launch.

Tests: `node --test tests/route-core.test.js` (18) and `node tests/route-style.js` (15).

## GPX export and import, in Settings (beta, v138)

Settings has a GPX section (`js/gpx.js`; reading and writing the file is `js/route-core.js`). No screen changed.

- **EXPORT MY ROUTE**: the directions line (the one being followed, else the last one worked out).
- **EXPORT MY RIDE TRACK**: where the rider went (the ride that is on, else the last solo ride).
  Both go to the phone's share sheet where it takes files, else a download.
- **IMPORT GPX**: one track kept on this phone (25 MB file at most, thinned to 4,000 points). **FOLLOW IT** starts
  directions to its end (a solo ride first when no ride is on) and the line is the track exactly as recorded: no
  router is asked, and off the line the rest of the track is shown from the nearest point. A recorded track has no
  turns in it, so there are no spoken turns: the line, the distance left and the arrival. **REMOVE** deletes it.
- Not yet: sharing an imported track with the riders of a group ride (each rider imports the file).

Test: `node tests/gpx.js` (15).

## Map along a route, for riding without signal (beta, v139)

Settings has MAP ALONG MY ROUTE (`js/corridor.js`; the tile list is `tilesForCorridor` in `js/route-core.js`). It
saves only the strip of map along the directions line (or the imported GPX track): every zoom to 14, one tile either
side from zoom 11 up. Compared with MAPS → DOWNLOAD THIS AREA (a square around a point):

| | Square area (as before) | Strip along a route (new) |
|---|---|---|
| 25 mile radius / 100 mile route | about 64 MB | about 18 MB |
| 50 mile radius / 200 mile route | about 244 MB | about 35 MB |
| 100 mile radius / 300 mile route | about 237 MB (one zoom less detail) | about 53 MB |
| Covers | everything around a place | the route and about 1.5 to 3 miles either side |

It writes into the same store the area download uses (IndexedDB `vici-tiles`), so the map reads it with no change, it
is listed under SAVED AREAS, and DELETE there removes it. Tiles already on the phone are not fetched again. Not with
your own map server (MAPS → ADVANCED). Off the strip there is no saved map: a detour needs signal or a saved area.
Test: `node tests/corridor.js` (12).

## A ride session persists (v140)

- **The leader's phone goes quiet.** A ride lives on the server, not on the leader's phone. Nothing ends or pauses it
  when the leader (or anyone) loses signal; only the leader's STOP ends it. The others keep seeing each other.
- **Back in signal.** With the app open, a rider's phone reconnects by itself (Overwatch: the live link is rebuilt, the
  positions kept meanwhile go up, the ride is fetched every 6 s in between).
- **The app was closed or dropped mid-ride** (no signal, battery, a call). Opened again within 12 hours it goes
  straight back into the group ride under way, with no tap (`liveRide` on the phone, checked in `refreshHome`). Not
  when the ride is over, or the rider left it: leaving on purpose forgets it.
- **A rider who left can rejoin.** Opening the ride again (RESUME RIDE, MY RIDES, an invite) asks "You left “ride”.
  Rejoin it?" and yes puts them back in. Before, they sat in the ride unseen: not shared, and not allowed to read the
  others' positions. Joining again with the code already worked.
- Not done: a ride whose leader never comes back stays under way until they end it (no automatic end, no hand-over of
  the lead).

Test: `node tests/persist.js` (11).

## Group ride prototype page (`proto/group-ride.html`)

A stand-alone look-and-feel prototype, not linked from the app and not in the offline shell: open
`/proto/group-ride.html`. One view only (from behind and above, following close), a made-up town and a simulated ride
of seven, so it needs no account, signal or map server. Top: next turn, distance, street, speed over the limit.
On the road: you (white arrow), the blue line, each rider as a dot with their name and the gap in seconds to the rider
in front (orange at 3 s or more). Bottom: IN FORMATION / who is falling back, and your spacing between the rider
behind and the rider ahead. It draws with the app's map engine (`vendor/maplibre-gl.js`) from shapes made in
`proto/group-ride.js`, so the real map and real riders can be put behind the same view later.

## SIMPLE VIEW in the ride (beta, v141)

The prototype's one view is now an option in the app: MENU → SIMPLE VIEW during a group ride, a solo ride or while
navigating, and Settings → START EVERY RIDE IN SIMPLE VIEW (`js/simple-view.js`, `css/simple.css`). It lies over the
ride screen and reads what that screen knows; nothing underneath is changed.

- Top: the next turn, how far, the street (the trip distance and the ride's name when not navigating); your speed,
  and the road's limit under it when known, red when you are over.
- Road: its own dark map from the app's tiles (saved areas and strips work), your directions as the blue line, you as
  the white arrow, each rider with a position as a dot with their name and the gap in seconds to the rider in front
  (distance beyond 10 s). The leader is marked; a rider the app has falling behind is orange; one not heard from for
  a minute is dimmed.
- Bottom: IN FORMATION, or who is falling back, and your spacing between the rider behind and the rider ahead.
- **+** and **−** on the right (v142): a closer or wider look, from half a zoom level closer to four levels out, in
  half-level steps, remembered. Only the camera's height changes; you stay followed in the same place on the screen.
- Your arrow has four sizes in Settings (v145): SMALL, MEDIUM, LARGE and XL, which is the size it always was.
- A tap brings up FULL VIEW and SOS. It steps aside by itself for an SOS, a roll call and the trip card with START.
- Gaps are measured along the way you are heading, so on a tight bend they are approximate. The extra map is only
  alive while the view is showing.

- **Practice run in it (v143).** Ride setup → Practice first? → PRACTICE IN SIMPLE VIEW runs the app's own simulation of
  the ride being set up (its meet spot, stops, end, radius, as leader or follower, 10 simulated riders, nothing saved or
  sent) in this view. The SIM controls are on the view (RIDE, then PIT STOP, FINISH, the speed, ✕); the 3-2-1 at
  roll-out is shown on the full screen. The ride's planned route is the blue line when you are following the leader.
  The view goes away with the run unless the setting is on. Test: `node tests/simple-sim.js` (12).

- **Roll call in it (v144).** The app's roll call (MENU → ROLL CALL, a leader's call, or ROLL CALL on a practice
  run's SIM bar) shows as a sheet over the map: the count, each rider HERE or how far away, I'M HERE, CALL ROLL for
  the leader, START RIDE in a practice run, BACK. It is filled from the app's own roll call list and presses the
  app's own buttons, so the two can never disagree. The view no longer steps aside for a roll call.

Test: `node tests/simple-view.js` (25).

## Simulated riders and test rides in the R1 database (2026-11-29)

Five accounts that are not people, for testing: Maya, Diego, Priya, Kenji and Zoe, each named "(sim)", with addresses
at `r1-test.invalid` and passwords nobody knows (they cannot be logged into). They follow the owner's account, so a
ride the owner creates with TELL FOLLOWERS on invites all five. They never answer, move or ride by themselves: their
answers and positions are whatever was written for them. Two scheduled rides were made with them: "Sunday Canyon Run
(test)" (the owner leads) and "Coast Cruise (test)" (Maya (sim) leads, the owner rides), both meeting in downtown
San Diego. Removing them is a delete, so it needs the owner's say.

## Shared leading: co-leaders, a stand-in leader, abandoned rides (v146)

What happens when the ride's creator signs out, their phone sleeps, or their signal drops: the ride itself always
carried on (it lives on the server), but only the creator could start or end it and nobody took their place.

- **Co-leaders.** The creator names them in GROUPS (role "co-leader": the `subhost` role with no team). A co-leader can
  start, end and edit the ride, run the countdown, share a destination, clear an SOS, manage teams and roles. Only the
  creator can cancel the ride, change its join codes, hand it over, or name and un-name co-leaders. A team leader is not
  a co-leader. The server enforces all of it (`is_ride_host`, `guard_ride_update`, `guard_member_update`:
  `db/r1/r1_04_co_leaders_abandoned_rides.sql`). STOP for a co-leader asks: end it or call a stop, or just leave.
- **Stand-in leader.** In a ride under way, when the leader has not been heard from for two minutes (or has left), the
  next rider who is being heard from becomes the group's reference point on every phone: the creator, then co-leaders,
  then the sweep, then the others in the order they joined (`leaderId` in `js/app.js`). Everyone is told once
  ("Cam is leading for now. Nora's phone is quiet."), and the leader has it back the moment they are heard from
  ("Nora is back in the lead."). Standing in gives no extra powers: those are the creator's and co-leaders'.
- **Abandoned rides.** A ride under way for over two hours with no position from anyone for two hours is ended by the
  server (`end_abandoned_rides`, every hour at :23).
- Not done: signing out mid-ride still neither leaves the ride nor warns you are leading one; the creator's own
  navigation does not pick up a destination a co-leader shares while the creator has one set.

Tests: `node tests/lead.js` (14, the app). The server rules were checked with 17 SQL cases as each kind of rider, then
rolled back.

## The ride manager and the phone's fallback (v147)

Two halves, because neither can cover a lost signal alone: the server cannot reach a phone with no signal, and a phone
with no signal cannot see the others.

**On the server: the ride manager** (`run_ride_manager`, every minute, `db/r1/r1_05_ride_manager.sql`). It looks after
every ride under way, whoever's phone is on.

- **One stand-in leader for everyone** (`rides.acting_lead`). The creator quiet for two minutes, or gone: co-leaders,
  then the sweep, then the others as they joined; back to the creator when they are heard from. Phones follow it while
  they are online. Riders cannot set it.
- **A silent rider is reported once** to the creator, co-leaders, team leaders and the sweep, in the app and as a
  notification ("No word from Ivo for 5 minutes"): not heard from for five minutes, and their last position over 300 m
  from every rider who is being heard from. Riders who went quiet together (a stop, the end of the ride) are not
  reported, and nothing is sent when nobody at all is being heard from.
- "Heard from" is the server's own clock (`positions.seen_at`), not the phone's.

**On the phone: regroup** (`js/regroup.js`). Needs no server.

- **Regroup points** are the ride's own planned stops and its end, in order (ride setup: STOPS and END).
- **No contact for three minutes** in a ride under way (nothing heard from any other rider, or the phone itself offline
  for a minute): it is said once, and a bar across the top of every view names the next regroup point ahead of you and
  how far, with GO for directions. It moves on as you pass a point and goes when the group is heard from again.
  Every phone applies the same rule to the same plan, so a split group waits at the same place.
- **With no signal the phone picks the stand-in leader itself**, by the server's rule.
- **A ride under way is kept on the phone** (`rideSnap`): opened again with no signal, it comes up with its roster,
  plan and regroup points, and catches up when the signal is back.

Not possible in a web app: phones talking to each other with no signal, working with the screen locked or the app in
the background, and a notification reaching a phone with no signal.

Tests: `node tests/regroup.js` (20, the app). The server job was checked with 9 SQL cases on a test ride, then rolled back.

## Fixes from the review (v149)

- **A team leader who loses their team is a rider, not a co-leader.** A co-leader is a `subhost` with no team, so a team
  leader whose team was deleted (or who was moved to "No group") used to become a co-leader, able to end the ride,
  without anyone choosing it. The server now makes them a rider (`db/r1/r1_06_team_leader_stays_leader.sql`), the
  team screen does the same, and a change the server refuses is now shown instead of looking done.
- **No signal is noticed even when the phone says it is online** (iPhones often do). The link also counts as down when
  position uploads are failing (`Overwatch.linkDown`). For 30 seconds of that, the phone works out the stand-in leader
  itself; for a minute, the regroup bar shows; and a ride opens from what the phone kept whenever the server cannot be
  reached. The phone's own "offline" still counts at once.

## The map makes room for the menu (v150)

With the menu up, the map used to stay full screen underneath it, so you (and most of the map) were hidden behind the
menu. Now the map gets shorter with the menu: it ends 28 px under the menu's top (so its rounded corners still sit on
map), and the camera puts you back in the middle of what is showing. It never gets shorter than 38% of the screen: a
screen that pops up taller (profile, settings) covers the rest. Sideways the menu is beside the map, so nothing changes.
Map framings that used to leave room for the menu (the trip preview, the orbit view) now leave only what is still under
it (`UI2.cover`). `css/ui2.css`, `applyH` in `js/ui2.js`. Test: `node tests/mapcut.js` (6).

## No signal during a group ride: outbox, low battery, signing out (v151)

- **Outbox.** With no signal, what a rider tells the group is kept on the phone instead of failing: an SOS, the SOS
  menu's WAIT FOR ME / I'M LOST / MECHANICAL ISSUE, messages, roll call answers, falling behind and back, check-ins,
  stops. It goes in order the moment the signal is back, each marked with when it really happened
  (`payload.queued_at`), and the rider is told both times. Kept through a reload for 3 hours. Not kept: timed things
  (the countdown, READY) and automatic statuses such as the fuel report, which the next one replaces. One the server
  turns down (the ride is over) is dropped. (`event` and `flushOutbox` in `js/app.js`.)
- **The SOS screens** say, with no data signal, that a call to 911 can still get through (any network carries it) and
  that the riders are alerted when the signal is back. The texts to 911 and to your emergency contact were already there.
- **Low battery.** The creator, co-leaders, team leaders and the sweep are told once per rider when a phone drops to
  15% ("Zed's phone battery is at 12%."), since a phone about to die is a rider about to go quiet.
- **Signing out during a ride** asks first and says what it means: a rider's position stops; for a leader the ride
  carries on and another rider stands in after two minutes; a solo ride ends and is saved.

Test: `node tests/outbox.js` (16).

## SIMPLE VIEW: the pace bar, catching up, the line ahead only (v152)

- **The pace bar** across the top: GOOD PACE (green, in formation), SLOW PACE (orange, you have fallen behind),
  CAUTION (yellow: another rider falling back, the leader's phone quiet, or this phone has lost the group; with no
  contact it names the regroup point and a tap starts directions there). Grey while riders gather or before anyone else
  is on the map; none on a solo ride. The turn and speed sit under it; the spacing bar is raised clear of the
  browser's own bar at the bottom. The regroup bar is not shown on top of it.
- **Falling behind** (outside the leader's radius for 8 s): the leaders are told at once (`left_behind`, in the app and
  as a notification; kept in the outbox with no signal), and directions switch to the leader (or whoever stands in) by
  road, following them as they ride on. Back inside the radius, the directions you had before come back
  (`catchUp` in `js/app.js`). Not in a practice run (its riders are simulated).
- **The blue line shows only what is ahead of you**: the part behind you goes as you ride.

Test: `node tests/pace.js` (16).

## Riders Pick, the search in SIMPLE VIEW, location accuracy (v153)

- **Riders Pick** (`js/picks.js`, `db/r1/r1_07_riders_pick.sql`). Known motorcycle roads (twisty, scenic), drawn in
  lime on every map (home, ride, SIMPLE VIEW), listed under a PICKS chip in the map search with their kind, length,
  distance and ratings. A road opens to its scores (overall, scenery, twisties), riders' notes, SHOW ON MAP, GO (the
  trip to its nearer end) and RATE. Tapping a lime road on a map opens it.
  - **The roads** come from OpenStreetMap (© OpenStreetMap contributors): the ways with the road's name in a box
    around it, loaded on the database server (`pick_seed_ask` / `pick_seed_collect`; `pick_seed_tick` retries one road
    every 5 minutes while the public Overpass servers are busy, then stops). First list: 13 roads in San Diego, Orange,
    Riverside and Los Angeles counties (`pick_wanted`).
  - **Rating needs a ride.** At the end of every ride (and every 10 minutes during one) the phone sends its own track
    to `check_ridden`, which turns down an implausible track (times out of order, jumps faster than 70 m/s) and records
    each pick the ride covered for at least 70% of its length within 60 m (`pick_ridden`: the pick, the rider, when).
    The track is not kept. Only then can that rider rate it: the server refuses a rating otherwise, and nobody can
    mark a road ridden by hand. The app says "Ride it with R1 to rate it" until then.
  - The ratings are R1 riders' own: none are made up. A track sent by a modified app could still be faked; this is
    the same trust as the positions a ride shares.
- **SIMPLE VIEW** has the map search at top left (the same search, every feature in it: addresses, GAS, POI, CUSTOM,
  LAYERS, PICKS; the view steps aside while it is open). The directions take the header under it, the speed at top
  right; the warning bar (GOOD PACE / SLOW PACE / CAUTION) sits low, just above the spacing bar.
- **Location accuracy** (`js/accuracy.js`). The estimating engine was already there (filtering, the route, the group's
  path, the road, confirm where you are, calibration with DIAGNOSTICS: see "Positioning help" above). Added: one
  answer for how sure the app is (good, fair, weak over 30 m, lost, approximate over 800 m); an approximate location
  (Precise Location off) is said once with where to switch it on; a ride that starts on weak GPS says so; SIMPLE VIEW's
  warning bar shows GPS WEAK (with how far out), GPS LOST and APPROXIMATE LOCATION. Falling behind still comes first.

Test: `node tests/picks.js` (16). The server side was checked with 9 SQL cases on a real road, then rolled back.

## Search: near you first, areas and road numbers (v154)

- **Near you first.** A search that names no place gives the first 15 results within 100 miles of you, nearest first
  among equally good matches (`ranked` with `local`). One that names a place searches wherever that is: a ZIP code, a
  state (its name, or its two letters at the end or after a comma: "julian ca"), a county ("county park" and "county
  road" are not counted as naming one), "city of", anything after a comma, or a city, town or county the results
  themselves are in ("1549 El Prado San Diego") (`placeNamed`). If nothing within 100 miles matches as well as
  something farther away, the farther ones are shown with a line saying so.
- **Areas.** National forests and other protected land, national parks, parks, nature reserves and recreation areas
  are asked for across the 100 miles (Photon with those kinds, and Overpass by name), and listed with a tree and
  their kind ("NATIONAL FOREST").
- **Roads by number** (`roadRef`): county routes ("S6", "S 6", "county road S6", "CR 12"), state and US routes
  ("hwy 79", "route 74", "SR 74", "US 395", "I 8"). Each road is listed once, at its nearest piece, as
  "South Grade Road (S 6)".

Tests: `node tests/search-local.js` (10); `node tests/search.js` updated for the 100-mile rule (a school named
"Elementary" 2,000 miles away and "Balboa Boulevard" 112 miles away are now left out unless a place is named).

## Deploy

Push to `main`. When you change any file under `css/` or `js/`, bump the cache name
(`viciniti-shell-vN`) in `sw.js` so installed copies pick up the update.

Measured, for the record (2026-11-23): the app's ~45 repeating timers together take about 2 ms of work per second
(0.2% of one core), so they were left as they are; the cost on a phone is GPS and drawing the map.
Minifying `js/` and `css/` at deploy was tried the same day: it saves about 80 KB on the wire (a quarter of the app's own
code, downloaded once and then kept by the service worker), but a Vercel build step changes how the Python voice
functions are built and their install failed, so it was taken out again.
