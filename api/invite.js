// Invite link preview: /i/CODE -> rich card (logo + ride name + date/time) for iMessage, WhatsApp, Facebook, X; then opens the app.
const SB = 'https://xzehemmclhwfcisvrdkn.supabase.co', KEY = 'sb_publishable_9s8VIEQS5c-86NiJvlsTSg_Qnsn4y8b';
const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
module.exports = async (req, res) => {
  const code = String((req.query && req.query.code) || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  let r = null;
  try {
    const resp = await fetch(SB + '/rest/v1/rpc/ride_preview', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_code: code }) });
    const d = await resp.json(); r = Array.isArray(d) ? d[0] : null;
  } catch (_) {}
  const tz = (r && r.tz) || 'America/Los_Angeles';
  const day = r && r.scheduled_at ? new Date(r.scheduled_at).toLocaleDateString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric' }) : 'Riding today';
  const t = (x) => new Date(x).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const rows = r ? [['Date', day], r.checkin_at && ['Check-in', t(r.checkin_at)], r.scheduled_at && ['Roll out', t(r.scheduled_at)], r.meeting_label && ['Meet', r.meeting_label], r.host_name && ['Host', r.host_name]].filter(Boolean) : [];
  const title = r ? `${r.name} — Ride Out on VICINITI` : 'You\'re invited to a Ride Out on VICINITI';
  const desc = r ? rows.map(([k, v]) => `${k}: ${v}`).join(' · ') : 'Meet up, follow the leader, nobody left behind.';
  // A host can replace the stock artwork with their own photo; only photos from this app's own storage bucket are accepted.
  const fl = r && r.flyer && typeof r.flyer === 'object' ? r.flyer : null;
  const photo = fl && typeof fl.photo === 'string' && fl.photo.startsWith(SB + '/storage/v1/object/public/flyers/') ? fl.photo : null;
  const style = fl && ['top', 'steel', 'center'].includes(fl.style) ? fl.style : 'top';
  const app = '/?join=' + code, img = photo || 'https://viciniti.vercel.app/logo.jpg';
  const custom = photo ? `<a class="f cu ${style}" href="${app}" aria-label="Open and join ${esc(r.name)}"><img src="${esc(photo)}" alt="">
<div class="tt"><h2>${esc(String(fl.title || r.name || '').toUpperCase())}</h2>${fl.tagline ? `<em>${esc(String(fl.tagline).toUpperCase())}</em>` : ''}</div>
<div class="bt">${fl.line ? `<b>${esc(fl.line)}</b>` : ''}${fl.notes ? `<span>${esc(fl.notes)}</span>` : ''}<i>RIDE CODE ${esc(code)} · TAP THE FLYER TO JOIN</i></div></a>` : '';
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
  res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="VICINITI">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(img)}">${photo ? '' : '<meta property="og:image:width" content="720"><meta property="og:image:height" content="720">'}
<meta property="og:url" content="https://viciniti.vercel.app/i/${code}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(img)}">
<style>body{margin:0;font-family:-apple-system,Helvetica,Arial,sans-serif;background:#0b0b0b;color:#fff;display:grid;place-items:center;min-height:100vh}
.c{max-width:460px;width:100%;padding:14px;box-sizing:border-box}
/* the whole flyer is one live link into the ride */
.f{position:relative;display:block;container-type:inline-size;border-radius:20px;overflow:hidden;box-shadow:0 14px 40px rgba(0,0,0,.6);color:#fff;text-decoration:none;aspect-ratio:1152/1728;background:#111}
.f img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.f p{position:absolute;left:6%;right:6%;margin:0;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:4.1vw;font-size:4.1cqw;font-weight:500;text-shadow:0 2px 8px rgba(0,0,0,.9);transform:translateY(-100%)}
.f p b{font-weight:800}.f .code{font-family:ui-monospace,Menlo,monospace;font-weight:700;font-size:2.7vw;font-size:2.7cqw;color:#ff3b2a}
.f .tap{font-size:2.4vw;font-size:2.4cqw;font-weight:600;opacity:.9}
.cu::before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(rgba(0,0,0,.78),rgba(0,0,0,0) 34%,rgba(0,0,0,0) 56%,rgba(0,0,0,.72) 80%,rgba(0,0,0,.93))}
.cu.center::before{background:linear-gradient(rgba(0,0,0,0) 46%,rgba(0,0,0,.38) 59%,rgba(0,0,0,0) 72%),linear-gradient(rgba(0,0,0,0) 56%,rgba(0,0,0,.72) 80%,rgba(0,0,0,.93))}
.cu .tt,.cu .bt{position:absolute;left:5%;right:5%;z-index:2;text-align:center;text-shadow:0 2px 10px rgba(0,0,0,.9)}
.cu .tt{top:5%}.cu.center .tt{top:auto;bottom:33%}
.cu h2{margin:0;font-weight:900;line-height:.95;font-size:17vw;font-size:17cqw;overflow-wrap:anywhere}
.cu.center h2{letter-spacing:.04em;font-size:15vw;font-size:15cqw}
.cu.steel h2{font-style:italic;background:linear-gradient(#fbfcfd,#b9bec4 28%,#f1f3f5 50%,#6d7379 56%,#aeb4ba 80%,#4c5157);-webkit-background-clip:text;background-clip:text;color:transparent;text-shadow:none;filter:drop-shadow(0 .6cqw 0 #17181a) drop-shadow(0 1cqw 2cqw rgba(0,0,0,.9))}
.cu em{display:block;margin-top:2.2cqw;font-style:normal;font-weight:800;letter-spacing:.1em;font-size:5vw;font-size:5cqw}.cu.steel em{font-style:italic;color:#d9dde1}
.cu .bt{bottom:2.6%;display:flex;flex-direction:column;gap:1.6cqw}
.cu .bt b{font-weight:600;font-size:5vw;font-size:5cqw;line-height:1.15}.cu .bt span{font-size:3.2vw;font-size:3.2cqw;line-height:1.35;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.cu .bt i{font-style:normal;font-family:ui-monospace,Menlo,monospace;font-weight:700;font-size:2.2vw;font-size:2.2cqw;opacity:.82;margin-top:1cqw}
.go{display:block;margin-top:14px;text-align:center;background:#30d158;color:#04130a;text-decoration:none;font-weight:800;letter-spacing:.12em;padding:17px;border-radius:999px;font-size:16px}
.s{margin-top:12px;text-align:center;font-size:13px;color:#8e8e93}</style></head>
<body><div class="c">${custom || `<a class="f" href="${app}" aria-label="Open and join ${esc(r ? r.name : 'this ride')}"><img src="/flyer.jpg" alt="VICINITI ride invite">
<p style="top:73.5%"><b>RIDE TITLE:</b> ${esc(r ? r.name : 'VICINITI Ride')}</p>
<p style="top:79%"><b>DATE:</b> ${esc(r && r.scheduled_at ? day : 'Today')}</p>
<p style="top:84.5%"><b>TIME:</b> ${esc(r && r.scheduled_at ? (r.checkin_at ? 'Check-in ' + t(r.checkin_at) + ' · ' : '') + 'Roll out ' + t(r.scheduled_at) : 'Rolling now')}</p>
<p style="top:90.5%"><b>LOCATION:</b> ${esc((r && r.meeting_label) || 'VICINITI ride app')}</p>
<p class="code" style="top:95.4%">RIDE CODE  ${esc(code)}</p><p class="tap" style="top:97.9%">TAP THE FLYER TO JOIN</p></a>`}
<a class="go" href="${app}">OPEN &amp; JOIN</a><div class="s">${r && r.host_name ? 'Hosted by ' + esc(r.host_name) + ' · ' : ''}Meet up · Follow the leader · Nobody left behind</div></div></body></html>`);
};
