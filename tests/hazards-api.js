// /api/hazards with the Caltrans, CHP and NIFC feeds faked: parsing, filtering and fallbacks.
const now = Math.floor(Date.now()/1000);
const lcs = { data: [
 { lcs: { index:'a', location:{ begin:{ beginDistrict:11, beginLocationName:'At SR-78', beginLatitude:'33.05', beginLongitude:'-116.6', beginRoute:'SR-79', beginDirection:'North' }, end:{ endLatitude:'33.07', endLongitude:'-116.6' } },
   closure:{ closureID:'C1', logNumber:'1', closureTimestamp:{ closureStartEpoch: String(now-3600), closureEndEpoch: String(now+3600) }, typeOfClosure:'Full', lanesClosed:'2', typeOfWork:'Paving', code1097:{ isCode1097:'true' }, code1098:{ isCode1098:'false' }, code1022:{ isCode1022:'false' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'33.0', beginLongitude:'-116.9' } }, closure:{ closureID:'C2', closureTimestamp:{ closureStartEpoch:String(now-7200), closureEndEpoch:String(now+60) }, typeOfClosure:'Lane', code1097:{ isCode1097:'true' }, code1098:{ isCode1098:'true' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'40.0', beginLongitude:'-122' } }, closure:{ closureID:'FAR', code1097:{ isCode1097:'true' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'32.9', beginLongitude:'-116.8' } }, closure:{ closureID:'SOON', closureTimestamp:{ closureStartEpoch:String(now+3*3600), closureEndEpoch:String(now+9*3600) }, typeOfClosure:'Lane', code1097:{ isCode1097:'false' } } } },
 { lcs: { location:{ begin:{ beginLatitude:'32.95', beginLongitude:'-116.8' } }, closure:{ closureID:'NEXTWEEK', closureTimestamp:{ closureStartEpoch:String(now+5*86400) }, code1097:{ isCode1097:'false' } } } }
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
  if (u.includes('WFIGS')) return {ok:false,status:500}; if (u.includes('USA_Wildfires')) return ok(fire); throw new Error('unexpected '+u); };
const h = require('../api/hazards.js');
const res = { h:{}, setHeader(k,v){this.h[k]=v}, end(b){ this.b=b } };
(async()=>{ await h({ query:{ bbox:'-117.3,32.5,-116.0,33.5' } }, res);
 const g=JSON.parse(res.b); console.log(JSON.stringify(g.sources), g.features.map(f=>[f.properties.kind,f.properties.title,f.properties.detail,f.properties.active,f.geometry.type]));
 console.log(calls.map(c=>c.slice(0,90)));
 const r2={h:{},setHeader(){},end(b){this.b=b}}; await h({query:{bbox:'bad'}}, r2); console.log(r2.statusCode, r2.b);
})();
