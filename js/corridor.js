/* MAP ALONG MY ROUTE (Settings, beta): saves only the strip of map along a route for riding without signal, instead of a
   whole square area (MAPS → DOWNLOAD THIS AREA). A 100 mile route is about 18 MB; the square that would cover it is
   over 200 MB. It writes into the SAME store the area download uses (IndexedDB "vici-tiles": tiles by "o/z/x/y", plus an
   "areas" record), so the map reads it with no change, it is listed under SAVED AREAS, and DELETE there removes it.
   Which tiles: js/route-core.js tilesForCorridor (every zoom to 14; one tile either side from zoom 11 up).
   The route is the directions line (being followed, else the last one worked out), else the imported GPX track. */
(function (w) {
  'use strict';
  const C = w.R1Core, d = w.document; if (!C) return;
  const DB = 'vici-tiles', MAXZ = 14, MB_PER_TILE = 0.028, PLANET = 'https://tiles.openfreemap.org/planet', FONTS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const K = { busy: false };
  const V = () => w.__V || {}, S = () => V().S || {};
  const toast = (m, ms) => { try { V().toast && V().toast(m, ms || 3500); } catch (_) {} };
  const units = () => (S().units === 'kmh' ? 'km' : 'mi');
  const db = () => new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore('tiles'); r.result.createObjectStore('areas', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function template() {
    try { const c = JSON.parse(localStorage.getItem('ofm') || 'null'); if (c && c.tmpl && Date.now() - c.t < 864e5) return c.tmpl; } catch (_) {}
    const r = await fetch(PLANET); if (!r.ok) throw new Error('Map server unavailable (' + r.status + ')');
    const tmpl = (await r.json()).tiles[0]; try { localStorage.setItem('ofm', JSON.stringify({ tmpl, t: Date.now() })); } catch (_) {} return tmpl;
  }
  // the route to save: [{ coords, name }] or null
  K.route = () => {
    const s = S(), nav = s.nav && s.nav.rt && !s.nav.rt.direct ? s.nav.rt.geometry.coordinates : null;
    if (nav && nav.length > 1) return { coords: nav, name: 'Route' + (s.target && s.target.label ? ' to ' + s.target.label : '') };
    const G = w.Gpx; if (G && G.lastRoute && G.lastRoute.length > 1) return { coords: G.lastRoute, name: 'Route' };
    const g = G && G.get && G.get(); if (g) return { coords: g.coords, name: g.name };
    return null;
  };
  K.plan = (coords) => { const keys = C.tilesForCorridor(coords, { maxZoom: MAXZ, buffer: 1 }), cum = C.cumulative(coords); return { keys, tiles: keys.length, mb: Math.max(1, Math.round(keys.length * MB_PER_TILE)), meters: cum[cum.length - 1] || 0 }; };
  K.save = async function (coords, name, onProgress, signal) {
    if ((localStorage.getItem('pmtiles') || '').trim()) throw new Error('Not available with your own map server (MAPS → ADVANCED).');
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {}
    const plan = K.plan(coords), tmpl = await template(), base = await db(); let i = 0, done = 0, bytes = 0, buf = [];
    const flush = async () => { if (!buf.length) return; const b = buf; buf = []; await new Promise((res, rej) => { const tx = base.transaction('tiles', 'readwrite'), st = tx.objectStore('tiles'); b.forEach(([k, v]) => st.put(v, k)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
    const worker = async () => {
      while (i < plan.keys.length) {
        if (signal && signal.aborted) throw new DOMException('Stopped', 'AbortError');
        const key = plan.keys[i++], id = 'o/' + key;
        if (!(await req(base.transaction('tiles').objectStore('tiles').count(id)))) {
          for (let n = 0; ; n++) {
            try { const r = await fetch(C.tileUrl(tmpl, key), { signal }); let a; if (r.status === 204 || r.status === 404) a = new ArrayBuffer(0); else if (!r.ok) throw new Error('Tile error ' + r.status); else a = await r.arrayBuffer(); buf.push([id, a]); bytes += a.byteLength; break; }
            catch (e) { if ((e && e.name === 'AbortError') || n >= 2) throw e; await new Promise((res) => setTimeout(res, 600)); }
          }
          if (buf.length >= 40) await flush();
        }
        done++; if (onProgress && done % 5 === 0) onProgress(done, plan.tiles, bytes);
      }
    };
    try { await Promise.all(Array.from({ length: 6 }, worker)); } finally { await flush().catch(() => {}); }   // what was fetched is kept, even when stopped
    onProgress && onProgress(plan.tiles, plan.tiles, bytes);
    for (const f of ['Noto Sans Regular', 'Noto Sans Bold']) for (const r of ['0-255', '256-511', '8192-8447']) { try { await fetch(FONTS.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r)); } catch (_) {} }
    // the record SAVED AREAS lists and deletes by: a box round the strip (with a margin of one zoom-11 tile for the side tiles, so DELETE finds them all)
    let x0 = 180, y0 = 90, x1 = -180, y1 = -90; coords.forEach((c) => { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); });
    const m = 0.2, mid = coords[coords.length >> 1];
    const area = { id: Date.now().toString(36), schema: 'omt', kind: 'corridor', name: (name || 'Route') + ' · ' + C.fmtDist(plan.meters, units()) + ' route', lat: mid[1], lng: mid[0], miles: Math.round(plan.meters / 1609.344), bbox: [x0 - m, y0 - m, x1 + m, y1 + m], maxz: MAXZ, tiles: plan.tiles, bytes, created: new Date().toISOString() };
    await req(base.transaction('areas', 'readwrite').objectStore('areas').put(area));
    return area;
  };

  /* ---- Settings ---- */
  let ctl = null;
  const $ = (id) => d.getElementById(id);
  async function go() {
    if (K.busy) return; const r = K.route();
    if (!r) return toast('No route yet. Start directions to a place, or import a GPX track, then save its map.', 5000);
    if (!navigator.onLine) return toast('Connect to Wi-Fi to download');
    const p = K.plan(r.coords);
    if (!confirm('Save the map along “' + r.name + '” (' + C.fmtDist(p.meters, units()) + ')?\n\nAbout ' + p.mb + ' MB. Use Wi-Fi.')) return;
    K.busy = true; ctl = new AbortController(); $('st-corr-go').disabled = true; $('st-corr-stop').hidden = false; $('st-corr-prog').textContent = 'Starting…';
    try {
      const a = await K.save(r.coords, r.name, (n, t, b) => { $('st-corr-bar').style.width = (100 * n / t) + '%'; $('st-corr-prog').textContent = n.toLocaleString() + ' / ' + t.toLocaleString() + ' tiles · ' + (b / 1048576).toFixed(1) + ' MB'; }, ctl.signal);
      toast('Saved: ' + a.name + '. It works without signal now (listed under OFFLINE MAPS).', 5000);
    } catch (e) { toast(e && e.name === 'AbortError' ? 'Download stopped' : 'Download failed: ' + (e && e.message), 4500); }
    K.busy = false; ctl = null; $('st-corr-go').disabled = false; $('st-corr-stop').hidden = true;
  }
  function wire() { if (!$('st-corr-go')) return; $('st-corr-go').onclick = go; $('st-corr-stop').onclick = () => ctl && ctl.abort(); }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', wire); else wire();
  w.Corridor = K;
})(window);
