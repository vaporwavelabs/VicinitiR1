const SHELL='viciniti-shell-v110', ASSETS='viciniti-assets-v1', AUDIO='viciniti-audio-v4';
const FILES=['./','./index.html','./css/app.css','./css/ui2.css','./css/radial.css','./css/search.css','./css/flyer.css','./css/group.css','./css/create.css','./css/sos.css','./css/landscape.css','./css/profile.css','./css/signs.css','./css/invites.css','./js/invites.js','./css/zoomguard.css','./js/zoomguard.js','./css/mapview.css','./js/mapview.js','./css/fullscreen.css','./js/fullscreen.js','./js/terrain.js','./js/staging.js','./css/staging.css','./js/detail.js','./js/track.js','./js/saver.js','./js/locate.js','./js/awake.js','./css/track.css','./vendor/supabase.js','./js/captcha.js','./vendor/maplibre-gl.js','./vendor/maplibre-gl.css','./vendor/pmtiles.js','./vendor/qrcode.js','./js/sos.js','./js/profile.js','./js/orb.js','./js/signs.js','./js/weather.js','./audio/genz/manifest.json','./audio/gthang/manifest.json','./audio/gthangf/manifest.json','./js/offline-map.js','./js/nav.js','./js/navicon.js','./js/voice.js','./js/gauges.js','./js/app.js','./js/ui2.js','./js/radial.js','./js/search.js','./js/flyer.js','./js/group.js','./js/layers.js','./css/layers.css','./js/sb-fallback.js','./css/safety.css','./js/safety.js','./js/waves.js','./css/waves.css','./css/auth.css','./login-bg.webp','./js/overwatch.js','./css/overwatch.css','./js/piper.js','./audio/manifest.json'];FILES.push('./manifest.webmanifest','./icon-192.png','./icon-512.png','./icon-maskable-192.png','./icon-maskable-512.png','./apple-touch-icon.png','./favicon-32.png','./badge-96.png','./avatars.webp');
function part(res,range){const m=range&&res.status===200&&/^bytes=(\d*)-(\d*)$/.exec(range.trim());if(!m)return res;
 return res.arrayBuffer().then(b=>{const n=b.byteLength;let a=m[1]===''?Math.max(0,n-(+m[2]||0)):+m[1],z=m[1]===''||m[2]===''?n-1:Math.min(+m[2],n-1);
  if(a>=n||a>z)return new Response('',{status:416,headers:{'Content-Range':'bytes */'+n}});
  return new Response(b.slice(a,z+1),{status:206,headers:{'Content-Type':res.headers.get('content-type')||'audio/mpeg','Content-Range':'bytes '+a+'-'+z+'/'+n,'Content-Length':String(z-a+1),'Accept-Ranges':'bytes'}});});}
// js/piper.js asks which recordings this worker serves before it keeps any clip (a worker from before an update does not answer)
self.addEventListener('message',e=>{const d=e.data;if(d&&d.viciniti==='audio?'&&e.ports&&e.ports[0])e.ports[0].postMessage(AUDIO);});
self.addEventListener('install',e=>e.waitUntil(caches.open(SHELL).then(c=>Promise.all(FILES.map(f=>c.add(f).catch(()=>{})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('viciniti-')&&![SHELL,ASSETS,AUDIO].includes(k)).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 if(u.hostname.endsWith('supabase.co'))return;
 if(u.hostname.endsWith('overpass-api.de'))return;
 if(u.origin===location.origin&&u.pathname.startsWith('/api/'))return;
 if(u.origin===location.origin&&u.pathname.includes('/speedometer/'))return;
 // voice pack clips (js/piper.js; audio/<language>/ and the Gen Z pack in audio/genz/): cache-first by path (query ignored), kept across app updates, never a stand-in page when missing.
 // AUDIO must match Piper.CACHE; bump both when the clips are re-recorded (activate then drops the old one).
 // A media element asks with Range: answer from the full clip with a 206, since iOS will not play a 200 given to a Range request.
 if(u.origin===location.origin&&u.pathname.startsWith('/audio/')&&u.pathname.endsWith('.mp3'))return e.respondWith(caches.open(AUDIO).then(c=>c.match(u.pathname).then(h=>h||fetch(u.pathname).then(res=>{if(res.status===200)e.waitUntil(c.put(u.pathname,res.clone()).catch(()=>{}));return res;})).then(res=>part(res,r.headers.get('range')))).catch(()=>new Response('',{status:504,statusText:'offline'})));
 const lib=['unpkg.com','cdn.jsdelivr.net','cdnjs.cloudflare.com','protomaps.github.io','fonts.googleapis.com','fonts.gstatic.com'].includes(u.hostname);
 if(u.hostname==='tiles.openfreemap.org'&&u.pathname.startsWith('/fonts/'))return e.respondWith(caches.match(r).then(h=>h||fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(ASSETS).then(x=>x.put(r,c));}return res;})));
 if(lib){e.respondWith(caches.match(r).then(hit=>hit||fetch(r).then(res=>{if(res.ok||res.type==='opaque'){const c=res.clone();caches.open(ASSETS).then(x=>x.put(r,c));}return res;})));return;}
 if(u.origin===location.origin){e.respondWith(fetch(r).then(res=>{if(res.ok){const c=res.clone();caches.open(SHELL).then(x=>x.put(r,c));}return res;}).catch(()=>caches.match(r,{ignoreSearch:true}).then(h=>h||caches.match('./index.html'))));}
});
self.addEventListener('push',e=>{let d={};try{d=e.data?e.data.json():{}}catch(_){d={body:e.data&&e.data.text()}}
 e.waitUntil(self.registration.showNotification(d.title||'Ridanza',{body:d.body||'',icon:'icon-192.png',badge:'badge-96.png',tag:d.tag,renotify:!!d.tag,requireInteraction:!!d.urgent,vibrate:d.urgent?[300,100,300,100,300]:[120,60,120],data:{url:d.url||'./'}}));});
self.addEventListener('notificationclick',e=>{e.notification.close();const url=new URL((e.notification.data&&e.notification.data.url)||'./',self.registration.scope).href;
 e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(ws=>{for(const w of ws){if(w.url.startsWith(self.registration.scope)&&'focus'in w){w.navigate(url);return w.focus();}}return clients.openWindow(url);}));});
