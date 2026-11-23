# Voice pack (Piper)

Recorded announcements played by `js/piper.js`. Vercel serves this folder as-is, at `/audio/...`.

```
audio/spanish/viciniti_<key>.mp3
audio/english/viciniti_<key>.mp3    (default language)
```

64 keys per language, listed in `manifest.json` (22 fixed lines, plus 6 distance lines at 100, 250, 300, 500, 1000, 1500 and 2500 ft).

## Adding or updating the clips

`viciniti_piper_multilang.py` writes `viciniti_audio/<language>/`. Copy those folders over the ones here:

```
cp viciniti_audio/spanish/*.mp3  audio/spanish/
cp viciniti_audio/english/*.mp3  audio/english/
node tests/piper.js --check     # every key in manifest.json has a file in both folders
```

Nothing else needs to change. If a clip is missing, the line is made in the same voice by the speech service
(`api/tts.py`): each language is one Piper voice (Español es_ES-sharvard-medium speaker 0,
English en_US-lessac-medium). The phone's own voice is never used. If you record with a different voice, change
`STD_MODEL` in `js/piper.js` and the model in the service to match, or names will be said by a different person.
Clips are cache-first on the phone, so a replaced clip is not picked up by itself (tapping SAVE VOICES OFFLINE again
keeps the saved copy). After you replace any clips, bump `CACHE` in `js/piper.js` and `AUDIO` in `sw.js` together
(now `viciniti-audio-v3`; next is `-v4`): the service worker then drops the old cache and phones download the new clips.
`npm run test:voice` checks that the two names match.

## Extra English voice packs (Gen Z, G-Thang)

Optional voices the rider picks in Settings under VOICE. The standard clips above stay the default.

```
audio/genz/pack.json            the pack's lines, word for word as written (navigation_voice v2.0)
audio/genz/manifest.json        category -> [{file, text, intensity, dir, ft, when}], read by js/piper.js
audio/genz/<category>_<NN>.mp3  one clip per line, 124 in all (64k mono), voice en_US-kusal-medium
audio/gthang/pack.json          G-Thang (90s West Coast), word for word as written; one level, "hard" (69 lines)
audio/gthang/explicit.json      the EXPLICIT LYRICS (18+) add-on: 16 lines written by the assistant, intensity "explicit"
audio/gthang/<category>_<NN>.mp3 and <category>_x<NN>.mp3   85 clips (69 + 16), voice en_US-norman-medium (light presence EQ, gentle compression and -18 LUFS loudness, see FILTERS in the generator)
```

The 18+ lines only enter the rotation while EXPLICIT LYRICS (18+) is on under G-Thang. It is off by default and asks for
confirmation (a warning dialog) before turning on; turning it off is instant. They are never the first line of a kind on
a trip, and SAVE VOICES OFFLINE only fetches them while the switch is on.

Lines the app cannot back up get `skip` in the manifest and never play: any line naming a traffic light (`skip: "light"`;
the route data has no traffic lights) and traffic lines offering a reroute (`skip: "offer"`; the traffic alert has no
reroute button). That leaves Gen Z 4 traffic lines and G-Thang 1 (plus 2 at 18+).

`viciniti_piper_packs.py --voices-dir ./piper-voices` writes the clips and the manifest from `pack.json`. Only the text
sent to Piper is respelled, following the pack's pronunciation_guide (the brainrot names go in as raw phonemes).
`dir`, `ft` and `when` are read from each line's own words. The player only plays a line naming a direction, a distance,
"now" or "soon" when that matches the real maneuver.

How events map to categories (pack on):
- nav start ("Target acquired"), and ride start while a route is set → `start_trip` (the distance and ETA are still spoken after it)
- the last prompt before a left or right turn (40 m or closer) → `turn_left` / `turn_right`
- earlier prompts for that turn → `countdown_to_turn`, only a line that fits. Otherwise the plain line is made in the pack's own voice.
- continue / straight prompts → `keep_straight`; highway exits (OSRM "off ramp") → `highway_exit`
- traffic alerts → `traffic_alert`, reroutes → `reroute`, target reached → `arrival`
- `pass_light` and `combo_lines` are recorded but not played: the route data has no traffic lights or two-step maneuvers.
- Everything else (roll call, joins, leaving, battery, hazards, group radius, ride complete…) is said in the pack's own
  voice by the speech service. A pack never plays a Standard recording: that is a different voice.
- SOS, medical, rider down and the crash warning never take a pack line. They are said plainly in the pack's voice, they
  still get through MUTE and VOICE off, and they still cut everything else off.

Intensity: MILD plays mild lines only, MEDIUM plays mild and medium, BRAINROT plays all. The no-repeat rotation follows the
pack: each category keeps its last 5 lines and never repeats one of the last 3. When every line was heard lately, the
history starts over. The first line of each kind on a trip is the mildest; after that the pick is random up to the chosen
intensity.

To add another pack, put its `pack.json` in `audio/<id>/` and run `viciniti_piper_packs.py --pack-id <id> --model <voice>`.
Then add one line to `PACKS` in `js/piper.js` (label, name, levels). A pack with one level gets no intensity picker.
SAVE VOICES OFFLINE saves the chosen voice's clips and the other lines every ride needs in that voice.
`npm run check:voice` checks that every line in pack.json has a clip.

## G-Thang (2026-11-23)

G-Thang was rewritten and re-recorded, and has a woman's voice too (`audio/gthangf/`). Both are made by
`tools/gthang_pack.py` (lines, recording, and a transcription check of every clip); what this file says above about
`viciniti_piper_packs.py`, the 69 + 16 lines and the per-category rotation is the old pack. Filipino was taken out.
