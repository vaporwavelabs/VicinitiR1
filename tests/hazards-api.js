// /api/hazards with the Caltrans, CHP and NIFC feeds faked: parsing, filtering and fallbacks.
const now = Math.floor(Date.now()/1000);
const lcs = { data: [
 { lcs: { index:'a', location:{ begin:{ beginDistrict:11, beginLocationName:'At SR-78', beginLatitude:'33.05', beginLongitude:'-116.6', beginRoute:'SR-79', beginDirection:'North' }, end:{ endLatitude:'33.07', endLongitude:'-116.6' } },
   closure:{ closureID:'C1', logNumber:'1', closureTimestamp:{ closureStartEpoch: String(now-3600), closureEndEpoch: String(now+3600) }, typeOfClosure:'Full', lanesClosed:'2', typeOfWork:'Paving', code1097:{ isCode1097:'true' }, code1098:{ isCode1098:'false' }, code1022:{ isCode1022:'false' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'33.0', beginLongitude:'-116.9' } }, closure:{ closureID:'C2', closureTimestamp:{ closureStartEpoch:String(now-7200), closureEndEpoch:String(now+60) }, typeOfClosure:'Lane', code1097:{ isCode1097:'true' }, code1098:{ isCode1098:'true' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'40.0', beginLongitude:'-122' } }, closure:{ closureID:'FAR', code1097:{ isCode1097:'true' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'32.9', beginLongitude:'-116.8' } }, closure:{ closureID:'SOON', closureTimestamp:{ closureStartEpoch:String(now+3*3600), closureEndEpoch:String(now+9*3600) }, typeOfClosure:'Lane', code1097:{ isCode1097:'false' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'32.95', beginLongitude:'-116.8' } }, closure:{ closureID:'NEXTWEEK', closureTimestamp:{ closureStartEpoch:String(now+5*86400) }, code1097:{ isCode1097:'false' } } } },
 // tonight's closure seen in the afternoon (the I-805 screenshot): starts in 9.5 h, not started
 { lcs: { location:{ begin:{ beginLatitude:'32.64', beginLongitude:'-117.05', beginRoute:'I-805', beginLocationName:'Telegraph Canyon Rd' }, end:{ endLatitude:'32.66', endLongitude:'-117.06' } }, closure:{ closureID:'I805', closureTimestamp:{ closureStartEpoch:String(now+9.5*3600), closureEndEpoch:String(now+11.5*3600) }, typeOfClosure:'Full', code1097:{ isCode1097:'false' } } } },
 // scheduled window started an hour ago, never reported in place
 { lcs: { location:{ begin:{ beginLatitude:'32.8', beginLongitude:'-116.9' } }, closure:{ closureID:'UNCONF', closureTimestamp:{ closureStartEpoch:String(now-3600), closureEndEpoch:String(now+3600) }, typeOfClosure:'Lane', code1097:{ isCode1097:'false' } } } },
 // a months-long permit window nobody reported in place
 { lcs: { location:{ begin:{ beginLatitude:'32.82', beginLongitude:'-116.9' } }, closure:{ closureID:'PERMIT', closureTimestamp:{ closureStartEpoch:String(now-170*86400), closureEndEpoch:String(now+90*86400) }, typeOfClosure:'Lane', code1097:{ isCode1097:'false' } } } },
 // its window ended 30 min ago, never reported ended
 { lcs: { location:{ begin:{ beginLatitude:'32.81', beginLongitude:'-116.9' } }, closure:{ closureID:'PAST', closureTimestamp:{ closureStartEpoch:String(now-5*3600), closureEndEpoch:String(now-1800) }, typeOfClosure:'Lane', code1097:{ isCode1097:'false' } } } }
]};
const xml = `<?xml version="1.0"?><State><Center ID="BCCC"><Dispatch ID="BCCC">
<Log ID="251113BC00123"><LogTime>"Nov 13 2026 10:41PM"</LogTime><LogType>"1183-Trfc Collision-Unkn Inj"</LogType><Location>"SR79 N / Julian Rd"</Location><LocationDesc>""</LocationDesc><Area>"El Cajon"</Area><LATLON>"33075000:116590000"</LATLON></Log>
<Log ID="x2"><LogTime>"Nov 13"</LogTime><LogType>"Traffic Hazard"</LogType><Location>"far"</Location><LATLON>"38589476:121418404"</LATLON></Log>
</Dispatch></Center></State>`;
const fire = { type:'FeatureCollection', features:[{ type:'Feature', properties:{ poly_IncidentName:'Border 9', poly_GISAcres: 1234.5, attr_PercentContained: 40 }, geometry:{ type:'Polygon', coordinates:[[[-116.7,32.7],[-116.6,32.7],[-116.6,32.8],[-116.7,32.7]]] } }]};
const calls=[];
global.fetch = async (u) => { calls.push(u); const ok=(v)=>({ok:true,status:200,json:async()=>v,text:async()=>v});
  if (u.includes('lcsStatusD11')) return ok(lcs); if (u.includes('lcsStatus')) return {ok:false,status:404};
  if (u.includes('sa.xml')) return ok(xml);
  if (u.includes('ccStatusD11')) return ok({ data: [ { cc: { index:'1', location:{ latitude:'32.85', longitude:'-116.45', route:'I-8', direction:'East', locationName:'Laguna Summit' }, statusData:{ status:'R-2', statusDescription:'Chains required on all vehicles except 4WD with snow tires.' } } },
    { cc: { index:'2', location:{ latitude:'32.86', longitude:'-116.5', route:'SR-79', locationName:'Julian' }, statusData:{ status:'R-0', statusDescription:'No chain controls.' } } } ] });
  if (u.includes('ccStatus')) return {ok:false,status:404};
  if (u.includes('WFIGS_Incident_Locations')) return ok({ type:'FeatureCollection', features:[ { id:1, type:'Feature', geometry:{ type:'Point', coordinates:[-116.7,32.9] }, properties:{ IncidentName:'Rattle', IncidentSize:40, PercentContained:0, FireDiscoveryDateTime: Date.now()-3600e3, IrwinID:'R1' } },
    { id:2, type:'Feature', geometry:{ type:'Point', coordinates:[-116.75,32.95] }, properties:{ IncidentName:'Done', IncidentSize:900, PercentContained:100 } },
    { id:3, type:'Feature', geometry:{ type:'Point', coordinates:[-116.8,32.96] }, properties:{ IncidentName:'Border 9', IncidentSize:1234, PercentContained:40 } } ] });
  if (u.includes('WFIGS')) return {ok:false,status:500}; if (u.includes('USA_Wildfires')) return ok(fire); throw new Error('unexpected '+u); };
const h = require('../api/hazards.js');
const res = { h:{}, setHeader(k,v){this.h[k]=v}, end(b){ this.b=b } };
(async()=>{ await h({ query:{ bbox:'-117.3,32.5,-116.0,33.5' } }, res);
 const g=JSON.parse(res.b); console.log(JSON.stringify(g.sources), g.features.map(f=>[f.properties.kind,f.properties.title,f.properties.detail,f.properties.active,f.geometry.type]));
 console.log(calls.map(c=>c.slice(0,90)));
 const kinds = g.features.map(f=>f.properties.kind+':'+f.properties.title), bad = [];
 const want = (ok, what) => { if (!ok) bad.push(what); console.log((ok?'PASS ':'FAIL ')+what); };
 want(kinds.includes('chain:CHAINS · R-2 · I-8') && !kinds.some(k=>/^chain:.*SR-79/.test(k)), 'chain controls in force are listed (R-2 on I-8); a road with none is not');
 want(kinds.includes('fire:FIRE · RATTLE') && !kinds.includes('fire:FIRE · DONE'), 'a new fire with no perimeter yet is a point; a contained one is left out');
 want(kinds.filter(k=>k==='fire:FIRE · BORDER 9').length===1, 'a fire already drawn as a perimeter is not listed twice');
 want(g.sources.chains===true && g.sources.newFires===true, 'sources say the chain and new-fire feeds answered');
 if (bad.length) process.exitCode = 1;
 // closures: what the app (v=2) and older copies of the app are sent
 const NAMES = ['C1','C2','SOON','NEXTWEEK','I805','UNCONF','PAST','PERMIT'];
 const ids = (gg) => gg.features.filter(f=>f.properties.kind==='closure').map(f=>NAMES.filter(n=>f.properties.id.startsWith('c'+n)).sort((a,b)=>b.length-a.length)[0]||f.properties.id);
 const v1 = ids(g);
 want(v1.includes('C1') && !v1.some(x=>/SOON|I805|UNCONF|PAST|NEXTWEEK/.test(x)), 'older app copies get only closures crews report in place', v1);
 const r3 = { h:{}, setHeader(k,v){this.h[k]=v}, end(b){ this.b=b } }; await h({ query:{ bbox:'-117.3,32.5,-116.0,33.5', v:'2' } }, r3);
 const g3 = JSON.parse(r3.b), v2 = ids(g3), by = (id) => g3.features.find(f=>f.properties.id.startsWith('c'+id));
 want(v2.includes('SOON') && v2.includes('I805') && v2.includes('UNCONF'), 'the app gets upcoming (within 24 h) and scheduled ones too, with their times', v2);
 want(!v2.includes('PAST') && !v2.includes('NEXTWEEK'), 'a closure whose window is over, or 5 days away, is not sent', v2);
 want(!v2.includes('PERMIT'), 'a months-long window nobody reported in place is not sent', v2);
 want(/Starts (tomorrow )?\d{1,2}:\d\d [AP]M \(in 9 h 30 min\)/.test(by('I805').properties.detail), 'the server writes times in California time, with the day', by('I805').properties.detail);
 const i805 = by('I805') && by('I805').properties;
 want(i805 && i805.active === false && i805.state === 'upcoming' && i805.started === false && Math.abs(i805.start - (now + 9.5*3600)*1000) < 1, 'tonight\'s I-805 closure is sent as upcoming, not active, with its start time', i805 && [i805.active, i805.state, i805.start]);
 want(by('I805').geometry.type === 'Point' && Array.isArray(i805.to), 'a closure is a point where it begins (no straight line across the map), its end kept as data');
 want(by('C1').properties.state === 'closed' && by('C1').properties.started === true && by('UNCONF').properties.state === 'scheduled', 'reported in place = closed; in its window but unreported = scheduled');
 want(typeof g3.sources.caltransAt === 'number' || g3.sources.caltransAt === null, 'the answer says when Caltrans last updated the data');
 // a district file Caltrans has not refreshed for an hour is not used
 const oldRec = JSON.parse(JSON.stringify(lcs)); oldRec.data.forEach((x) => (x.lcs.recordTimestamp = { recordEpoch: String(now - 3600) }));
 const f0 = global.fetch; global.fetch = async (u) => u.includes('lcsStatusD11') ? ({ ok:true, status:200, json: async()=>oldRec }) : f0(u);
 delete require.cache[require.resolve('../api/hazards.js')]; const h2 = require('../api/hazards.js');
 const r4 = { h:{}, setHeader(){}, end(b){ this.b=b } }; await h2({ query:{ bbox:'-117.3,32.5,-116.0,33.5', v:'2', only:'closure' } }, r4);
 const g4 = JSON.parse(r4.b); global.fetch = f0;
 want(g4.features.length === 0 && g4.sources.caltrans === false && g4.sources.caltransStale === 1, 'an hour-old Caltrans file is not used: no closures, and the answer says Caltrans is unavailable', g4.sources);
 if (bad.length) process.exitCode = 1;
 const r2={h:{},setHeader(){},end(b){this.b=b}}; await h({query:{bbox:'bad'}}, r2); console.log(r2.statusCode, r2.b);
})();
