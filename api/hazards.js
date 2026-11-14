// Road hazards for the map, in one GeoJSON FeatureCollection:
//   - Caltrans lane and road closures (Lane Closure System, CWWP2), active now or starting within 12 hours
//   - CHP live incidents (the public CAD feed)
//   - Active wildfire perimeters (NIFC WFIGS)
// GET /api/hazards?bbox=west,south,east,north   (bbox is clamped to about 300 km across)
// The browser cannot read the Caltrans and CHP feeds directly (no CORS), so this function fetches, trims and caches them.
// Every feed is optional: if one is down the others still come back, and `sources` says which ones answered.

const TTL = 120e3;
const cache = new Map();
async function get(url, kind, ms = 9000) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'Viciniti/1.0 (group ride app)' } });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    const v = kind === 'json' ? await r.json() : await r.text();
    cache.set(url, { t: Date.now(), v });
    return v;
  } finally { clearTimeout(timer); }
}

const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
const yes = (v) => v === true || /^(true|yes|y|1)$/i.test(String(v == null ? '' : v).trim());
const inBox = (b, lat, lng) => lat != null && lng != null && lat >= b[1] && lat <= b[3] && lng >= b[0] && lng <= b[2];
const overlaps = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

/* ---------- Caltrans lane closures ---------- */
// rough boxes for the Southern California districts; a district is only downloaded when the map overlaps it
const DISTRICTS = {
  7: [-119.5, 33.7, -117.6, 34.9],   // Los Angeles, Ventura
  8: [-117.8, 33.4, -114.1, 35.81],  // Riverside, San Bernardino
  11: [-117.65, 32.5, -114.4, 33.51], // San Diego, Imperial
  12: [-118.13, 33.38, -117.41, 33.95] // Orange
};
// The records nest begin/end/closure details a few levels deep; flatten each one to its leaf keys so a change in the
// nesting does not break the parser. Field names are from the CWWP2 LCS field description.
function flat(o, out = {}) {
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') flat(v, out); else if (!(k in out)) out[k] = v; }
  return out;
}
async function closures(box) {
  const ds = Object.entries(DISTRICTS).filter(([, b]) => overlaps(b, box)).map(([d]) => d);
  const now = Date.now() / 1000, F = [];
  const res = await Promise.allSettled(ds.map((d) => { const dd = String(d).padStart(2, '0'); return get(`https://cwwp2.dot.ca.gov/data/d${d}/lcs/lcsStatusD${dd}.json`, 'json'); }));
  let ok = 0;
  for (const r of res) {
    if (r.status !== 'fulfilled') continue; ok++;
    const list = Array.isArray(r.value && r.value.data) ? r.value.data : [];
    for (const rec of list) {
      const f = flat(rec.lcs || rec);
      const lat = num(f.beginLatitude), lng = num(f.beginLongitude), lat2 = num(f.endLatitude), lng2 = num(f.endLongitude);
      if (!inBox(box, lat, lng) && !inBox(box, lat2, lng2)) continue;
      if (yes(f.isCode1098) || yes(f.isCode1022)) continue; // ended or cancelled
      const start = num(f.closureStartEpoch), end = num(f.closureEndEpoch), started = yes(f.isCode1097);
      const active = started || (start != null && start <= now && (end == null || end > now));
      const soon = !active && start != null && start > now && start - now < 12 * 3600;
      if (!active && !soon) continue;
      // past its scheduled end (with an hour's grace for overruns) even if nobody logged it as finished
      if (end != null && end < now - 3600) continue;
      const full = /full/i.test(String(f.typeOfClosure || ''));
      const route = [f.beginRoute, f.beginDirection && !/n\/a|null/i.test(f.beginDirection) ? f.beginDirection : ''].filter(Boolean).join(' ');
      const coords = lat2 != null && lng2 != null && (lat2 !== lat || lng2 !== lng) ? [[lng, lat], [lng2, lat2]] : [[lng, lat]];
      F.push({
        type: 'Feature',
        geometry: coords.length > 1 ? { type: 'LineString', coordinates: coords } : { type: 'Point', coordinates: coords[0] },
        properties: {
          kind: 'closure', id: 'c' + (f.closureID || '') + (f.logNumber || '') + lat, sev: full ? 3 : 2, active, full,
          title: (full ? 'FULL CLOSURE' : (f.typeOfClosure ? String(f.typeOfClosure).toUpperCase() + ' CLOSURE' : 'LANE CLOSURE')) + (route ? ' · ' + route : ''),
          detail: [f.beginLocationName, f.lanesClosed ? 'Lanes: ' + f.lanesClosed : '', f.typeOfWork, active ? 'Active now' : 'Starts ' + new Date(start * 1000).toLocaleTimeString('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · '),
          until: end ? end * 1000 : null
        }
      });
    }
  }
  return { F, ok: ds.length ? ok > 0 : true, asked: ds.length };
}

/* ---------- CHP incidents ---------- */
// <Log ID="..."><LogTime>"..."</LogTime><LogType>"1183-Trfc Collision-Unkn Inj"</LogType><Location>"..."</Location>
// <LocationDesc>"..."</LocationDesc><Area>"..."</Area><LATLON>"32712345:117123456"</LATLON>...</Log>
// Values come wrapped in quotes. LATLON is degrees x 1,000,000 with the longitude given as a positive west value.
const tag = (s, t) => { const m = s.match(new RegExp('<' + t + '>([\\s\\S]*?)</' + t + '>', 'i')); return m ? m[1].replace(/^\s*"|"\s*$/g, '').replace(/&amp;/g, '&').trim() : ''; };
function latlon(v) {
  const m = String(v || '').match(/(-?\d+(?:\.\d+)?)\s*[:,]\s*(-?\d+(?:\.\d+)?)/); if (!m) return null;
  let lat = +m[1], lng = +m[2];
  if (Math.abs(lat) > 1000) lat /= 1e6; if (Math.abs(lng) > 1000) lng /= 1e6;
  if (lng > 0) lng = -lng; // California: west longitude
  return lat && lng ? [lat, lng] : null;
}
const SEV = [[/fire|hazmat|fatal|1144|roadway closure|sigalert/i, 3], [/collision|crash|1183|1182|1181|1179|animal|debris|hazard|1125|disabled|1126|wrong way/i, 2]];
async function incidents(box) {
  const xml = await get('https://media.chp.ca.gov/sa_xml/sa.xml', 'text');
  const F = [];
  for (const m of xml.matchAll(/<Log\b([^>]*)>([\s\S]*?)<\/Log>/gi)) {
    const body = m[2], ll = latlon(tag(body, 'LATLON')); if (!ll || !inBox(box, ll[0], ll[1])) continue;
    if (/media log|newsworthy/i.test(tag(body, 'Location') + ' ' + tag(body, 'LocationDesc'))) continue;   // press notes, not road events
    const type = tag(body, 'LogType'), id = (m[1].match(/ID="([^"]+)"/i) || [])[1] || ll.join(',');
    const what = type.replace(/^\s*[\w-]*\d[\w-]*\s*-\s*/, '') || 'Incident';
    const sev = (SEV.find(([re]) => re.test(type)) || [0, 1])[1];
    F.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [ll[1], ll[0]] },
      properties: { kind: 'incident', id: 'i' + id, sev, title: 'CHP · ' + what.toUpperCase(), detail: [tag(body, 'Location'), tag(body, 'LocationDesc'), tag(body, 'Area'), tag(body, 'LogTime')].filter(Boolean).join(' · ') } });
  }
  return F;
}

/* ---------- wildfire perimeters ---------- */
const FIRE = [
  'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query',
  'https://services9.arcgis.com/RHVPKKiFTONKtxq3/ArcGIS/rest/services/USA_Wildfires_v1/FeatureServer/1/query'
];
async function fires(box) {
  const q = new URLSearchParams({ where: '1=1', geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', outSR: '4326', maxAllowableOffset: '0.0008', geometryPrecision: '5', resultRecordCount: '200', f: 'geojson' });
  let lastErr;
  for (const base of FIRE) {
    try {
      const g = await get(base + '?' + q, 'json', 12000);
      if (!g || !Array.isArray(g.features)) throw new Error('bad fire data');
      return g.features.filter((f) => f.geometry).map((f, i) => {
        const p = f.properties || {}, pick = (...k) => { for (const x of k) if (p[x] != null && p[x] !== '') return p[x]; return null; };
        const name = pick('poly_IncidentName', 'attr_IncidentName', 'IncidentName', 'poly_FeatureCategory') || 'Wildfire';
        const acres = num(pick('poly_GISAcres', 'GISAcres', 'attr_IncidentSize', 'DailyAcres')), pct = num(pick('attr_PercentContained', 'PercentContained'));
        return { type: 'Feature', geometry: f.geometry, properties: { kind: 'fire', id: 'f' + (pick('poly_IRWINID', 'attr_IrwinID', 'IrwinID', 'OBJECTID') || i), sev: 3,
          title: 'FIRE · ' + String(name).toUpperCase(), detail: [acres != null ? Math.round(acres).toLocaleString('en-US') + ' acres' : '', pct != null ? Math.round(pct) + '% contained' : ''].filter(Boolean).join(' · ') } };
      });
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

module.exports = async (req, res) => {
  const b = String((req.query && req.query.bbox) || '').split(',').map(Number);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (b.length !== 4 || b.some((x) => !Number.isFinite(x)) || b[0] >= b[2] || b[1] >= b[3]) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'bbox=west,south,east,north required' })); }
  // keep requests to a regional size around the middle of what was asked
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, hw = Math.min((b[2] - b[0]) / 2, 1.6), hh = Math.min((b[3] - b[1]) / 2, 1.4);
  const box = [cx - hw, cy - hh, cx + hw, cy + hh].map((v) => +v.toFixed(4));
  const want = new Set(String((req.query && req.query.only) || 'closure,incident,fire').split(','));
  const [c, i, f] = await Promise.allSettled([want.has('closure') ? closures(box) : null, want.has('incident') ? incidents(box) : null, want.has('fire') ? fires(box) : null]);
  const features = [], sources = {};
  if (want.has('closure')) { sources.caltrans = c.status === 'fulfilled' && c.value.ok; if (c.status === 'fulfilled') features.push(...c.value.F); }
  if (want.has('incident')) { sources.chp = i.status === 'fulfilled'; if (i.status === 'fulfilled') features.push(...i.value); }
  if (want.has('fire')) { sources.fires = f.status === 'fulfilled'; if (f.status === 'fulfilled') features.push(...f.value); }
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=120, stale-while-revalidate=300');
  res.end(JSON.stringify({ type: 'FeatureCollection', bbox: box, at: Date.now(), sources, features }));
};
