# Voice pack (Piper)

Recorded announcements played by `js/piper.js`. Vercel serves this folder as-is, at `/audio/...`.

```
audio/filipino/viciniti_<key>.mp3   (default language)
audio/spanish/viciniti_<key>.mp3
audio/english/viciniti_<key>.mp3
```

64 keys per language, listed in `manifest.json` (22 fixed lines, plus 6 distance lines at 100, 250, 300, 500, 1000, 1500 and 2500 ft).

## Adding or updating the clips

`viciniti_piper_multilang.py` writes `viciniti_audio/<language>/`. Copy those three folders over the ones here:

```
cp viciniti_audio/filipino/*.mp3 audio/filipino/
cp viciniti_audio/spanish/*.mp3  audio/spanish/
cp viciniti_audio/english/*.mp3  audio/english/
node tests/piper.js --check     # every key in manifest.json has a file in all three folders
```

Nothing else needs to change. If a clip is missing, the app speaks that line with the phone voice instead.
Clips are cache-first on the phone, so a replaced clip is not picked up by itself (tapping SAVE VOICES OFFLINE again
keeps the saved copy). After you replace any clips, bump `CACHE` in `js/piper.js` and `AUDIO` in `sw.js` together
(e.g. to `viciniti-audio-v2`): the service worker then drops the old cache and phones download the new clips.
`npm run test:voice` checks that the two names match.

## Extra English voice packs (Gen Z)

Optional packs the rider picks in Settings under VOICE PACK. The standard clips above stay the default.

```
audio/genz/pack.json            the pack's lines, word for word as written (navigation_voice v2.0)
audio/genz/manifest.json        category -> [{file, text, intensity, dir, ft, when}], read by js/piper.js
audio/genz/<category>_<NN>.mp3  one clip per line, 124 in all (64k mono), voice en_US-kusal-medium
```

`viciniti_piper_packs.py --voices-dir ./piper-voices` writes the clips and the manifest from `pack.json`. Only the text
sent to Piper is respelled, following the pack's pronunciation_guide (the brainrot names go in as raw phonemes).
`dir`, `ft` and `when` are read from each line's own words. The player only plays a line naming a direction, a distance,
"now" or "soon" when that matches the real maneuver.

How events map to categories (pack on):
- nav start ("Target acquired"), and ride start while a route is set → `start_trip` (the distance and ETA are still spoken after it)
- the last prompt before a left or right turn (40 m or closer) → `turn_left` / `turn_right`
- earlier prompts for that turn → `countdown_to_turn`, only a line that fits. Otherwise the standard English turn clip plays.
- continue / straight prompts → `keep_straight`; highway exits (OSRM "off ramp") → `highway_exit`
- traffic alerts → `traffic_alert`, reroutes → `reroute`, target reached → `arrival`
- `pass_light` and `combo_lines` are recorded but not played: the route data has no traffic lights or two-step maneuvers.
- Everything else (roll call, joins, leaving, battery, hazards, group radius, ride complete…) plays the standard English clips.
- SOS, medical, rider down and the crash countdown never use a pack. They always play the standard voice in the rider's
  language, they still get through MUTE and VOICE off, and they still cut everything else off.

Intensity: MILD plays mild lines only, MEDIUM plays mild and medium, BRAINROT plays all. The no-repeat rotation follows the
pack: each category keeps its last 5 lines and never repeats one of the last 3. When every line was heard lately, the
history starts over. The first line of each kind on a trip is the mildest; after that the pick is random up to the chosen
intensity.

To add another pack, put its `pack.json` in `audio/<id>/` and run `viciniti_piper_packs.py --pack-id <id> --model <voice>`.
Then add one line to `PACKS` in `js/piper.js` (label, name, levels). A pack with one level gets no intensity picker.
SAVE VOICES OFFLINE saves the chosen pack's clips too, along with the English clips it falls back to.
`npm run check:voice` checks that every line in pack.json has a clip.
