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
