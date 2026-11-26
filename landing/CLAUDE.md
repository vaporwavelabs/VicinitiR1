# RIDANZA landing page (v0.4.9) - handoff notes

Static site, no build step. Open index.html directly or serve the folder with any static server
(for example `python -m http.server 8080`). It works offline: no external loads except optional
YouTube (nocookie) / Vimeo embeds in v2t-tiles.js.

Source of truth: these 57 files are byte-identical (sha1) to the live Vercel deploy
dpl_7qVGVCo6Q3mc8aq7owEkvgmkW6vK (ridanza-preview.vercel.app), generator commit 8e13d22.

## Layout
- index.html: page markup (noindex robots meta is on; links are # placeholders)
- site.css / site.js: base page styles and behavior
- v2t-theme.css: colors and type tokens
- v2t-scenes.js/.css: scroll scenes; v2t-depth.js/.css: depth/parallax layers
- v2t-tiles.js/.css: tile grid and video embeds; v2t-phonetour.js/.css: phone tour section
- v2t-dev.js/.css: dev mode editor (below)
- template.json: the template data the page was generated from
- img/: webp images (hash-named); fonts/: Anton + Inter woff2 (OFL); LICENSES/: licence texts

## RIDANZA changes since v0.4.9 (not from the generator)
- Opening: 7 scenes. Each title has one lime letter (slide `hl` in template.json, class `is-hl`), and in scene
  order they spell RIDANZA: Journey (R), Ride solo (I), Discover your path (D), Discover your path (A),
  No rider left behind (N), Hazards ahead (Z), Arrive together (A). The lime letter sits in front of the rider
  cut-out (`front`, with `allowFront` on), so it is never hidden.
- Scroll parallax (v2t-scenes.js sets `--ds-r`, v2t-depth.css uses it): the title layer drifts about 3x as far as
  the photo while you scroll; photo and cut-out move together so they stay lined up.
- New images: a generated night sky + treeline cut-out (scene 3, a stand-in for the owner's own photo) and a rider
  cut-out for the hero photo (scene 6, from its depth layers).
- Dev mode: select one letter, then "Lime letter" sets that scene's lime letter.
- If the generator re-exports the site, these edits are lost unless they are made there too.

## Dev mode
Add `?dev=1` to the URL. You can select items to move or replace them, edit text inline,
send text layers in front of or behind images, undo, and reset. Edits are saved to localStorage
and can be exported as template.json.

## Deploy
Vercel project "ridanza-preview", framework none, output directory "." (the folder root).

## Notes
Photos and app screens belong to the RIDANZA owner. Fonts are OFL; keep LICENSES/ with the site.
