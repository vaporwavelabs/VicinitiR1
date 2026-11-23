// Map layers: trails, group spread, fuel ring, CHP/fire data, hazard pins, no-signal spots. Runs with a stand-in map, so no tiles are needed.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'localhost') {
      if (u.pathname.startsWith('/api/hazards')) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', at: Date.now(), sources: { caltrans: true, chp: true, fires: true }, features: [
        { type: 'Feature', properties: { kind: 'incident', id: 'i1', sev: 2, title: 'CHP · TRFC COLLISION', detail: 'test' }, geometry: { type: 'Point', coordinates: [-117.16, 32.725] } },
        { type: 'Feature', properties: { kind: 'fire', id: 'f1', sev: 3, title: 'FIRE · TEST', detail: '' }, geometry: { type: 'Polygon', coordinates: [[[-117.0, 32.7], [-116.9, 32.7], [-116.9, 32.8], [-117.0, 32.7]]] } }] }) });
      const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
      if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
    }
    return r.fulfill({ status: 404, body: '' });
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('PE ' + e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push('CE ' + m.text().slice(0, 150)); });
  await pg.goto('http://localhost/'); await pg.waitForTimeout(2500); await pg.evaluate(() => { document.body.classList.remove('ui2-auth'); });
  console.log('loaded', await pg.evaluate(() => ({ L: !!window.Layers, V: !!window.__V, sb: !!window.supabase, btn: !!document.getElementById('rl-ly') })));
  // fake MapLibre map that records what the layers module draws
  await pg.evaluate(() => {
    const src = {}, lay = {}; const m = { getSource: (i) => src[i], addSource: (i) => (src[i] = { data: null, setData(d) { this.data = d; } }), getLayer: (i) => lay[i], addLayer: (l) => (lay[l.id] = l), on() {}, isStyleLoaded: () => true, getCenter: () => ({ lat: 32.72, lng: -117.16 }) };
    window.__fake = { src, lay }; const S = __V.S;
    S.map = { map: m }; S.demo = true; S.user = { id: 'me' }; S.feed = [];
    S.ride = { id: 'r1', host_id: 'lead', status: 'live', radius_ft: 300 }; S.solo = false;
    S.members.clear(); ['me', 'lead', 'dee'].forEach((id) => S.members.set(id, { user_id: id, role: id === 'lead' ? 'host' : 'rider', status: 'synced', profile: { display_name: id === 'dee' ? 'Dee Rivera' : id } }));
    S.me = { lat: 32.7157, lng: -117.1611, speed: 15, t: Date.now() };
    S.positions.set('lead', { user_id: 'lead', lat: 32.7300, lng: -117.1611 });
    S.positions.set('dee', { user_id: 'dee', lat: 32.7000, lng: -117.1611 });   // ~3.3 km behind the leader
    document.body.classList.add('riding');
    window.__said = []; const o = __V.say; __V.say = (t) => window.__said.push(t);
  });
  await pg.waitForTimeout(3000);
  console.log('dbg', await pg.evaluate(() => { try { Layers.draw(); } catch (e) { return 'ERR ' + e.stack; } return { map: !!(__V.S.map && __V.S.map.map), src: Object.keys(__fake.src), body: document.body.className }; }));
  // move riders so trails form
  await pg.evaluate(() => { const S = __V.S; S.me = { lat: 32.7167, lng: -117.1611, speed: 15, t: Date.now() }; S.positions.get('lead').lat += 0.001; });
  await pg.waitForTimeout(4500);
  const r1 = await pg.evaluate(() => { const s = __fake.src, f = (k) => (s[k] && s[k].data ? s[k].data.features : []);
    return { layers: Object.keys(__fake.lay).length, trail: f('ly-trail').length, spread: f('ly-spread').map((x) => x.properties.color + ' ' + (x.properties.t || '')), haz: f('ly-haz').length, fuel: f('ly-fuel').map((x) => x.properties.t || x.properties.k), said: window.__said, toast: document.getElementById('toast').innerText }; });
  console.log(JSON.stringify(r1, null, 1));
  // panel: open, drop a pin, filled up, toggle a layer off
  // the layer options are a LAYERS tab under the magnifier now
  await pg.evaluate(() => { document.getElementById('sr-btn').click(); document.querySelector('#sr-pan [data-k=layers]').click(); }); await pg.waitForTimeout(400);
  await pg.evaluate(() => document.querySelector('[data-pin=gravel]').click()); await pg.waitForTimeout(2500);
  const r2 = await pg.evaluate(() => ({ open: !document.getElementById('ly-pan').hidden, pins: __fake.src['ly-pin'].data.features.map((x) => x.properties.t), feed: __V.S.feed.map((e) => JSON.stringify(e.payload)).slice(0, 4), info: document.getElementById('ly-info').innerText, tank: document.getElementById('ly-tank').textContent, left: document.getElementById('ly-left').textContent }));
  console.log(JSON.stringify(r2, null, 1));
  await pg.evaluate(() => document.querySelector('[data-ly=trails]').click()); await pg.waitForTimeout(2500);
  console.log('trails off ->', await pg.evaluate(() => __fake.src['ly-trail'].data.features.length), await pg.evaluate(() => localStorage.getItem('lyOn')));
  // no-signal: go offline in a group (non-demo) and watch a cell get recorded
  await pg.evaluate(() => { __V.S.demo = false; document.getElementById('led-sync').classList.remove('blue'); __V.event = async () => ({ error: null }); });
  await pg.waitForTimeout(7500);
  console.log('sig cells', await pg.evaluate(() => Object.keys(Layers.sig).length), await pg.evaluate(() => __fake.src['ly-sig'].data.features.length));
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'layers-panel.png') });
  console.log('errors', errs.filter((e) => !/Failed to load resource|404/.test(e)).slice(0, 10));
  await b.close();
})();
