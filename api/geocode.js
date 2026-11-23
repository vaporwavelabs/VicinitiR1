// Street addresses with a house number, for the US: the Census Bureau's geocoder (public, no key). The app's other
// search sources are built on OpenStreetMap, which has few US house numbers and misses some streets altogether.
// GET /api/geocode?q=2231 Ironwood Circle, San Diego, CA 92154  ->  [{ name, sub, lat, lng }]
// Only the typed address is sent on; nothing is stored. Answers may be kept by the CDN for a day.
const titled = (s) => String(s || '').toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Ne|Nw|Se|Sw)\b/g, (m) => m.toUpperCase());
module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  const site = req.headers['sec-fetch-site']; if (site && site !== 'same-origin' && site !== 'none') { res.statusCode = 403; return res.end('[]'); }
  const q = String((req.query && req.query.q) || '').replace(/\s+/g, ' ').trim().slice(0, 140);
  if (q.length < 6 || !/\d/.test(q) || !/[a-z]/i.test(q)) { res.statusCode = 400; return res.end('[]'); }
  const out = [];
  try {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 8000);
    const u = 'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=' + encodeURIComponent(q);
    const r = await fetch(u, { signal: ac.signal, headers: { 'User-Agent': 'Ridanza/1.0 (group ride app)' } }); clearTimeout(t);
    const j = r.ok ? await r.json() : null;
    for (const m of ((j && j.result && j.result.addressMatches) || []).slice(0, 5)) {
      const c = m.coordinates || {}, a = m.addressComponents || {}; if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
      const parts = String(m.matchedAddress || '').split(',').map((x) => x.trim());
      out.push({ name: titled(parts[0] || q), sub: [titled(a.city || parts[1]), (a.state || parts[2] || '').toUpperCase(), a.zip || parts[3] || ''].filter(Boolean).join(', '), lat: +c.y.toFixed(6), lng: +c.x.toFixed(6) });
    }
  } catch (_) { res.statusCode = 200; }
  res.setHeader('Cache-Control', out.length ? 'public, max-age=3600, s-maxage=86400' : 'public, max-age=60, s-maxage=300');
  res.end(JSON.stringify(out));
};
