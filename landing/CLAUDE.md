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

## Dev mode
Add `?dev=1` to the URL. You can select items to move or replace them, edit text inline,
send text layers in front of or behind images, undo, and reset. Edits are saved to localStorage
and can be exported as template.json.

## Deploy
Vercel project "ridanza-preview", framework none, output directory "." (the folder root).

## Notes
Photos and app screens belong to the RIDANZA owner. Fonts are OFL; keep LICENSES/ with the site.
