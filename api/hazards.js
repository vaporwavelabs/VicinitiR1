// Road hazards for the map, in one GeoJSON FeatureCollection:
//   - Caltrans lane and road closures (Lane Closure System, CWWP2) with their start and end times: in place now, or (for
//     the app, ?v=2) starting within 24 hours so a ride can be checked against when it reaches them
//   - CHP live incidents (the public CAD feed)
//   - Active wildfire perimeters (NIFC WFIGS), and new fires not mapped yet (WFIGS incident points)
//   - Caltrans chain controls on mountain highways (R-1/R-2/R-3: not safe on a motorcycle)
// GET /api/hazards?bbox=west,south,east,north   (bbox is clamped to about 300 km across)
// The browser cannot read the Caltrans and CHP feeds directly (no CORS), so this function fetches, trims and caches them.
// Every feed is optional: if one is down the others still come back, and `sources` says which ones answered.

const TTL = 60e3;
const cache = new Map();
async function get(url, kind, ms = 9000) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'Ridanza/1.0 (group ride app)' } });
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
// Closure times are compared with the clock by js/closure-time.js (shared with the app, so both agree).
const CT = require('../js/closure-time.js');
const STALE = 45 * 60e3;   // a district file Caltrans has not refreshed for this long is not used (it updates every 5 minutes)
const AHEAD = 24 * 3600e3; // upcoming closures are sent this far ahead, so a ride can be checked against when it reaches them
async function closures(box, v2) {
  const ds = Object.entries(DISTRICTS).filter(([, b]) => overlaps(b, box)).map(([d]) => d);
  const now = Date.now(), F = [];
  const res = await Promise.allSettled(ds.map((d) => { const dd = String(d).padStart(2, '0'); return get(`https://cwwp2.dot.ca.gov/data/d${d}/lcs/lcsStatusD${dd}.json`, 'json'); }));
  let ok = 0, stale = 0, feedAt = null;
  for (const r of res) {
    if (r.status !== 'fulfilled') continue;
    const list = Array.isArray(r.value && r.value.data) ? r.value.data : [];
    // when Caltrans last wrote this file (every record carries it); an old file means old statuses, so it is left out
    let rec = 0; for (const x of list.slice(0, 50)) { const t = num(flat(x.lcs || x).recordEpoch); if (t && t > rec) rec = t; }
    if (rec && now - rec * 1000 > STALE) { stale++; continue; }
    ok++; if (rec) feedAt = Math.max(feedAt || 0, rec * 1000);
    for (const x of list) {
      const f = flat(x.lcs || x);
      const lat = num(f.beginLatitude), lng = num(f.beginLongitude), lat2 = num(f.endLatitude), lng2 = num(f.endLongitude);
      if (!inBox(box, lat, lng) && !inBox(box, lat2, lng2)) continue;
      if (yes(f.isCode1098) || yes(f.isCode1022)) continue; // ended or cancelled
      const s0 = num(f.closureStartEpoch), e0 = num(f.closureEndEpoch);
      const c = {
        start: s0 ? s0 * 1000 : null,
        end: yes(f.isClosureEndIndefinite) || !e0 || e0 >= 32503708740 ? null : e0 * 1000,   // 2999-12-31 means "no set end"
        started: yes(f.isCode1097), startedAt: num(f.code1097Epoch) ? num(f.code1097Epoch) * 1000 : null
      };
      const st = CT.state(c, now);
      if (st === 'over' || st === 'unknown') continue;
      const inPlace = st === 'closed' || st === 'overrun';
      // older copies of the app draw everything they are sent as a closed road, so they only get what crews report in place
      if (!v2 && !inPlace) continue;
      if (st === 'upcoming' && c.start - now > AHEAD) continue;
      const full = /full/i.test(String(f.typeOfClosure || ''));
      const route = [f.beginRoute, f.beginDirection && !/n\/a|null/i.test(f.beginDirection) ? f.beginDirection : (f.travelFlowDirection && !/n\/a|null|\//i.test(f.travelFlowDirection) ? f.travelFlowDirection : '')].filter(Boolean).join(' ');
      const where = [f.beginLocationName, f.lanesClosed ? 'Lanes: ' + f.lanesClosed : '', f.typeOfWork].filter(Boolean).join(' · ');
      // a sign where the closure begins. No straight line to where it ends: that line ran across the map like a road.
      F.push({
        type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
        properties: Object.assign({
          kind: 'closure', id: 'c' + (f.closureID || '') + (f.logNumber || '') + lat, sev: full ? 3 : 2, full, active: inPlace, state: st,
          title: (full ? 'FULL CLOSURE' : (f.typeOfClosure ? String(f.typeOfClosure).toUpperCase() + ' CLOSURE' : 'LANE CLOSURE')) + (route ? ' · ' + route : ''),
          where, detail: [where, CT.label(c, now, 'America/Los_Angeles')].filter(Boolean).join(' · '),
          to: lat2 != null && lng2 != null && (lat2 !== lat || lng2 !== lng) ? [lng2, lat2] : null, until: c.end
        }, c)
      });
    }
  }
  return { F, ok: ds.length ? ok > 0 : true, asked: ds.length, stale, feedAt };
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

/* ---------- Caltrans chain controls (2026-11-26) ----------
   In snow Caltrans posts chain controls on mountain highways (R-1, R-2, R-3). For a motorcycle any of them means the
   road is not safe to ride. Mountain districts only; a district is downloaded only when the area overlaps it. */
const CC_DISTRICTS = {
  2: [-123.9, 39.9, -119.9, 42.0],    // Redding: I-5 Siskiyous, SR-299, SR-89
  3: [-122.6, 38.3, -119.8, 40.3],    // Sacramento: I-80 Donner, US-50 Echo Summit
  6: [-120.9, 35.7, -117.9, 37.7],    // Fresno: SR-168, SR-41 Yosemite
  7: [-119.5, 34.0, -117.6, 34.9],    // Los Angeles: I-5 Grapevine, SR-2
  8: [-117.8, 33.4, -114.1, 35.81],   // San Bernardino: SR-18, SR-330, I-15 Cajon
  9: [-119.7, 35.7, -115.6, 38.8],    // Bishop: US-395, SR-158
  10: [-121.6, 37.2, -119.2, 38.9],   // Stockton: SR-4, SR-88, SR-108, SR-120
  11: [-117.65, 32.5, -114.4, 33.51]  // San Diego: I-8 Laguna summit, SR-79
};
const noChains = (st, desc) => !st || /^(r-?0|n\/?a|none|no)\b/i.test(String(st).trim()) || /no chain|not in effect|lifted/i.test(String(desc || ''));
async function chains(box) {
  const ds = Object.entries(CC_DISTRICTS).filter(([, b]) => overlaps(b, box)).map(([d]) => d);
  const F = []; let ok = 0;
  const res = await Promise.allSettled(ds.map((d) => { const dd = String(d).padStart(2, '0'); return get(`https://cwwp2.dot.ca.gov/data/d${d}/cc/ccStatusD${dd}.json`, 'json'); }));
  for (const r of res) {
    if (r.status !== 'fulfilled') continue; ok++;
    const list = Array.isArray(r.value && r.value.data) ? r.value.data : [];
    for (const rec of list) {
      const f = flat(rec.cc || rec), lat = num(f.latitude), lng = num(f.longitude);
      if (!inBox(box, lat, lng)) continue;
      const st = f.status, desc = f.statusDescription || '';
      if (noChains(st, desc)) continue;
      const level = (String(st).match(/R-?\s*(\d)/i) || [])[1];
      const where = [f.route, f.direction, f.locationName || f.nearbyPlace].filter(Boolean).join(' ');
      F.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: { kind: 'chain', id: 'cc' + (f.index || '') + lat + lng, sev: 3, active: true, level: level ? +level : null,
        title: 'CHAINS · ' + (level ? 'R-' + level + ' · ' : '') + (f.route || 'MOUNTAIN ROAD').toString().toUpperCase(), detail: [where, String(desc).slice(0, 160)].filter(Boolean).join(' · ') } });
    }
  }
  return { ok: ok > 0 || !ds.length, F };
}

/* ---------- new wildfires (points): reported fires that have no mapped perimeter yet (NIFC WFIGS, public) ---------- */
const FIRE_PTS = 'https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Incident_Locations_Current/FeatureServer/0/query';
async function firePoints(box) {
  const q = new URLSearchParams({ where: "IncidentTypeCategory='WF'", geometry: box.join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects',
    outFields: 'IncidentName,IncidentSize,PercentContained,FireDiscoveryDateTime,IrwinID,UniqueFireIdentifier', outSR: '4326', resultRecordCount: '200', f: 'geojson' });
  const g = await get(FIRE_PTS + '?' + q, 'json', 12000);
  if (!g || !Array.isArray(g.features)) throw new Error('bad fire points');
  const now = Date.now();
  return g.features.filter((f) => f.geometry && f.geometry.type === 'Point').map((f) => {
    const p = f.properties || {}, pct = num(p.PercentContained), acres = num(p.IncidentSize), found = num(p.FireDiscoveryDateTime);
    if (pct != null && pct >= 100) return null;                                     // contained
    if (found != null && now - found > 21 * 86400e3 && (acres == null || acres < 100)) return null;   // an old small one still listed
    return { type: 'Feature', geometry: f.geometry, properties: { kind: 'fire', point: true, id: 'fp' + (p.IrwinID || p.UniqueFireIdentifier || f.id), sev: 3, name: String(p.IncidentName || 'Wildfire').toUpperCase(),
      title: 'FIRE · ' + String(p.IncidentName || 'Wildfire').toUpperCase(), detail: [acres != null ? Math.round(acres).toLocaleString('en-US') + ' acres' : 'New fire', pct != null ? Math.round(pct) + '% contained' : ''].filter(Boolean).join(' · ') } };
  }).filter(Boolean);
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
  const want = new Set(String((req.query && req.query.only) || 'closure,incident,fire,chain').split(','));
  const v2 = Number(req.query && req.query.v) >= 2;
  const [c, i, f, cc, fp] = await Promise.allSettled([want.has('closure') ? closures(box, v2) : null, want.has('incident') ? incidents(box) : null, want.has('fire') ? fires(box) : null, want.has('chain') ? chains(box) : null, want.has('fire') ? firePoints(box) : null]);
  const features = [], sources = {};
  if (want.has('closure')) { sources.caltrans = c.status === 'fulfilled' && c.value.ok; if (c.status === 'fulfilled') { features.push(...c.value.F); sources.caltransAt = c.value.feedAt; if (c.value.stale) sources.caltransStale = c.value.stale; } }
  if (want.has('incident')) { sources.chp = i.status === 'fulfilled'; if (i.status === 'fulfilled') features.push(...i.value); }
  if (want.has('fire')) { sources.fires = f.status === 'fulfilled'; if (f.status === 'fulfilled') features.push(...f.value); }
  if (want.has('fire')) { sources.newFires = fp.status === 'fulfilled'; if (fp.status === 'fulfilled') {   // a reported fire already drawn as a perimeter is not shown twice
    const named = new Set(features.filter((x) => x.properties.kind === 'fire' && !x.properties.point).map((x) => x.properties.title));
    features.push(...fp.value.filter((x) => !named.has(x.properties.title))); } }
  if (want.has('chain')) { sources.chains = cc.status === 'fulfilled' && cc.value.ok; if (cc.status === 'fulfilled') features.push(...cc.value.F); }
  // short caching: a closure's status (in place, ended) can change at any minute
  res.setHeader('Cache-Control', 'public, max-age=30, s-maxage=60, stale-while-revalidate=60');
  res.end(JSON.stringify({ type: 'FeatureCollection', bbox: box, at: Date.now(), sources, features }));
};
