/* ===== VICINITI flyer maker: your own photo with the ride's details laid over it =====
   Three layouts, drawn on a 1152x1728 canvas (2:3, the size of a phone poster):
     top    — big title across the top, tagline under it
     steel  — the same, with an italic brushed-metal title
     center — title across the lower middle of the photo
   All three put the route and date line, the notes, and the ride code with its invite link along the bottom.
   The host's photo is also saved with the ride so the invite link (/i/CODE) shows the same flyer. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Flyer) return;
  const S = V.S, $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const W = 1152, H = 1728, FONT = '"Exo 2", system-ui, sans-serif';
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const F = window.Flyer = { ride: null, img: null, file: null, o: null, W, H };

  /* ---------- drawing ---------- */
  function fit(x, text, weight, max, maxW, min, style) {
    let size = max; for (;;) { x.font = `${style || ''} ${weight} ${size}px ${FONT}`; if (x.measureText(text).width <= maxW || size <= min) return size; size -= 2; }
  }
  const spacing = (x, em, size) => { try { x.letterSpacing = (em * size).toFixed(1) + 'px'; } catch (_) {} };
  function wrap(x, text, maxW, maxLines) {
    const out = []; let line = '';
    for (const w of String(text).split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line);
    if (out.length > maxLines) { out.length = maxLines; let l = out[maxLines - 1]; while (l.length > 3 && x.measureText(l + '…').width > maxW) l = l.slice(0, -1); out[maxLines - 1] = l.replace(/[\s.,;:]+$/, '') + '…'; }
    return out;
  }
  function backdrop(x, img) {
    if (img) { const s = Math.max(W / img.width, H / img.height), w = img.width * s, h = img.height * s; x.drawImage(img, (W - w) / 2, (H - h) / 2, w, h); return; }
    // no photo yet: smoky dark stand-in so the layout can still be previewed and shared
    x.fillStyle = '#0a0a0b'; x.fillRect(0, 0, W, H);
    [[0.3, 0.35, 620, 'rgba(120,124,132,.28)'], [0.75, 0.55, 700, 'rgba(90,94,102,.24)'], [0.45, 0.8, 560, 'rgba(140,144,150,.16)']].forEach(([cx, cy, r, c]) => { const g = x.createRadialGradient(W * cx, H * cy, 0, W * cx, H * cy, r); g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); });
  }
  function draw(canvas, img, o) {
    canvas.width = W; canvas.height = H; const x = canvas.getContext('2d'); x.textBaseline = 'alphabetic'; x.textAlign = 'center';
    backdrop(x, img);
    const title = String(o.title || '').trim().toUpperCase(), tag = String(o.tagline || '').trim().toUpperCase(), line = String(o.line || '').trim(), notes = String(o.notes || '').trim(), top = o.style !== 'center';
    // shading so white type reads on any photo
    let g = x.createLinearGradient(0, H * 0.56, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.55, 'rgba(0,0,0,.72)'); g.addColorStop(1, 'rgba(0,0,0,.93)'); x.fillStyle = g; x.fillRect(0, H * 0.56, W, H * 0.44);
    if (top) { g = x.createLinearGradient(0, 0, 0, H * 0.34); g.addColorStop(0, 'rgba(0,0,0,.78)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H * 0.34); }
    else { g = x.createLinearGradient(0, H * 0.46, 0, H * 0.72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,.38)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, H * 0.46, W, H * 0.26); }

    /* title + tagline */
    let ty = top ? 0 : H * 0.615, ts = 0;
    if (title) {
      if (o.style === 'steel') {
        ts = fit(x, title, 900, 280, W * 0.88, 40, 'italic'); ty = 130 + ts * 0.78; spacing(x, 0, ts);
        x.lineJoin = 'round';
        x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 26; x.shadowOffsetY = 12; x.fillStyle = '#17181a'; for (let i = 9; i >= 1; i--) x.fillText(title, W / 2 + i * 0.9, ty + i * 1.5);   // extruded edge
        x.shadowColor = 'transparent'; x.shadowBlur = 0; x.shadowOffsetY = 0;
        const m = x.createLinearGradient(0, ty - ts * 0.78, 0, ty + ts * 0.04);
        [[0, '#fbfcfd'], [0.28, '#b9bec4'], [0.5, '#f1f3f5'], [0.56, '#6d7379'], [0.8, '#aeb4ba'], [1, '#4c5157']].forEach(([p, c]) => m.addColorStop(p, c));
        x.fillStyle = m; x.fillText(title, W / 2, ty); x.lineWidth = Math.max(2, ts * 0.012); x.strokeStyle = 'rgba(255,255,255,.55)'; x.strokeText(title, W / 2, ty);
      } else {
        const wide = o.style === 'center'; ts = fit(x, title, 900, wide ? 230 : 270, W * (wide ? 0.8 : 0.86), 40); if (top) ty = 120 + ts * 0.78;
        spacing(x, wide ? 0.04 : 0, ts); x.fillStyle = '#fff'; x.shadowColor = 'rgba(255,255,255,.35)'; x.shadowBlur = 34; x.fillText(title, W / 2, ty);
        x.shadowColor = 'rgba(0,0,0,.8)'; x.shadowBlur = 18; x.shadowOffsetY = 4; x.fillText(title, W / 2, ty); x.shadowOffsetY = 0;
      }
    }
    F.last = { titleSize: ts, titleWidth: title ? x.measureText(title).width : 0 };
    if (tag) {
      const s = fit(x, tag, 800, o.style === 'steel' ? 68 : 62, W * 0.84, 30, o.style === 'steel' ? 'italic' : ''); spacing(x, 0.1, s);
      x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 14; x.shadowOffsetY = 3; x.fillStyle = o.style === 'steel' ? '#d9dde1' : '#fff';
      x.fillText(tag, W / 2 + (0.1 * s) / 2, (title ? ty : top ? 150 : H * 0.6) + s * 1.42);
    }
    spacing(x, 0, 0);

    /* bottom block: details line, notes, then the code and live link */
    x.shadowColor = 'rgba(0,0,0,.9)'; x.shadowBlur = 12; x.shadowOffsetY = 2; x.fillStyle = '#fff';
    x.font = `400 37px ${FONT}`; const nl = notes ? wrap(x, notes, W * 0.86, 3) : [];
    const footY = H - 44, notesTop = footY - 62 - (nl.length - 1) * 50, lineY = nl.length ? notesTop - 74 : footY - 78;
    if (line) { const s = fit(x, line, 600, 60, W * 0.9, 30); x.font = `600 ${s}px ${FONT}`; x.fillText(line, W / 2, lineY); }
    x.font = `400 37px ${FONT}`; nl.forEach((l, i) => x.fillText(l, W / 2, notesTop + i * 50));
    if (o.code) { x.font = `700 25px "JetBrains Mono", ui-monospace, monospace`; x.fillStyle = 'rgba(255,255,255,.82)'; x.fillText(`RIDE CODE ${o.code}  ·  ${String(o.link || '').replace(/^https?:\/\//, '')}`, W / 2, footY); }
    x.shadowColor = 'transparent';
    return canvas;
  }
  F.draw = draw;

  /* ---------- defaults from the ride ---------- */
  function defaults(r) {
    const when = r.scheduled_at ? new Date(r.scheduled_at) : null;
    const day = when ? when.toLocaleDateString([], { weekday: 'long' }).toUpperCase() + ' ' + when.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: '2-digit' }) : 'TODAY';
    const place = r.meeting_label ? r.meeting_label + (r.end_label ? ' to ' + r.end_label : '') : '';
    let link = ''; try { link = V.joinUrl(r); } catch (_) {}
    return { style: 'top', title: r.name || 'Group Ride', tagline: 'RIDE OUT', line: [place, day].filter(Boolean).join(' · '), notes: r.notes || '', code: r.code || '', link };
  }

  /* ---------- UI ---------- */
  const el = document.createElement('div'); el.id = 'fly'; el.hidden = true;
  el.innerHTML = `<div class='fl-head'><b>INVITE FLYER</b><button type='button' id='fl-x' aria-label='Close'>✕</button></div>
<div class='fl-body'>
  <div class='fl-prev'><canvas id='fl-c' width='${W}' height='${H}' aria-label='Flyer preview'></canvas></div>
  <label class='fl-pick'><input type='file' id='fl-file' accept='image/*'><span id='fl-pick-t'>CHOOSE YOUR PHOTO</span></label>
  <div class='fl-styles' role='group' aria-label='Layout'><button type='button' data-st='top'>TITLE ON TOP</button><button type='button' data-st='steel'>STEEL TITLE</button><button type='button' data-st='center'>TITLE IN MIDDLE</button></div>
  <label class='fl-f'>TITLE<input id='fl-title' maxlength='28' autocomplete='off'></label>
  <label class='fl-f'>TAGLINE<input id='fl-tag' maxlength='40' autocomplete='off' placeholder='e.g. SUNDAY RIDE OUT'></label>
  <label class='fl-f'>WHERE AND WHEN<input id='fl-line' maxlength='60' autocomplete='off'></label>
  <label class='fl-f'>NOTES<textarea id='fl-notes' maxlength='170' rows='2' placeholder='Anything riders should know'></textarea></label>
  <p class='fl-hint' id='fl-hint'></p>
</div>
<div class='fl-keys'><button type='button' id='fl-save'>SAVE</button><button type='button' id='fl-share'>SHARE FLYER</button></div>`;
  (document.getElementById('device') || document.body).appendChild(el);
  const C = $('#fl-c'), IN = { title: $('#fl-title'), tagline: $('#fl-tag'), line: $('#fl-line'), notes: $('#fl-notes') };
  const key = () => 'flyer:' + ((F.ride && F.ride.id) || 'x');
  let raf = 0;
  const render = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { draw(C, F.img, F.o); $$('.fl-styles button', el).forEach((b) => b.classList.toggle('on', b.dataset.st === F.o.style)); }); };
  const remember = () => { try { const { style, title, tagline, line, notes } = F.o; localStorage.setItem(key(), JSON.stringify({ style, title, tagline, line, notes })); } catch (_) {} };
  const isHost = () => !!(F.ride && S.user && F.ride.host_id === S.user.id && !S.demo && V.sb);

  async function loadPhoto(src) { const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async'; await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = src; }); return img; }
  async function open(r) {
    if (!r) return; F.ride = r; F.img = null; F.file = null; F.saved = null;
    let kept = null; try { kept = JSON.parse(localStorage.getItem(key()) || 'null'); } catch (_) {}
    const fl = r.flyer && typeof r.flyer === 'object' ? r.flyer : null;
    F.o = Object.assign(defaults(r), fl ? { style: fl.style, title: fl.title, tagline: fl.tagline, line: fl.line, notes: fl.notes } : {}, kept || {});
    if (!['top', 'steel', 'center'].includes(F.o.style)) F.o.style = 'top';
    Object.keys(IN).forEach((k) => (IN[k].value = F.o[k] || ''));
    $('#fl-pick-t').textContent = 'CHOOSE YOUR PHOTO'; $('#fl-file').value = '';
    $('#fl-hint').textContent = isHost() ? 'As host, your photo also becomes the picture on this ride’s invite link.' : 'The invite link is added to the flyer and sent with it.';
    el.hidden = false; document.body.classList.add('fl-open'); render();
    try { await document.fonts.load(`900 100px ${FONT}`); await document.fonts.load(`italic 900 100px ${FONT}`); } catch (_) {} render();
    if (fl && fl.photo) { try { F.img = await loadPhoto(fl.photo); F.saved = fl.photo; $('#fl-pick-t').textContent = 'CHANGE PHOTO'; render(); } catch (_) {} }
  }
  function close() { el.hidden = true; document.body.classList.remove('fl-open'); }
  F.open = open; F.close = close;

  $('#fl-x').onclick = () => { tap(); close(); };
  $('#fl-file').onchange = async (e) => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('Pick a photo');
    try { const url = URL.createObjectURL(f); F.img = await loadPhoto(url); F.file = f; F.saved = null; $('#fl-pick-t').textContent = 'CHANGE PHOTO'; render(); }
    catch (_) { toast('That photo couldn’t be opened. Try another one.', 3000); }
  };
  $$('.fl-styles button', el).forEach((b) => (b.onclick = () => { tap(); F.o.style = b.dataset.st; remember(); render(); }));
  Object.keys(IN).forEach((k) => IN[k].addEventListener('input', () => { F.o[k] = IN[k].value; remember(); render(); }));

  /* ---------- output ---------- */
  const blobOf = (canvas, q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));
  // the bare photo, sized down, is what the invite page shows under its own live text
  async function photoBlob() {
    const img = F.img, s = Math.min(1, 1500 / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return blobOf(c, 0.82);
  }
  async function publish() {
    if (!isHost()) return false;
    const r = F.ride, { style, title, tagline, line, notes } = F.o;
    try {
      let photo = F.saved;
      if (F.file && F.img && !photo) {
        const path = `${S.user.id}/${r.id}-${Date.now()}.jpg`, up = await V.sb.storage.from('flyers').upload(path, await photoBlob(), { contentType: 'image/jpeg', cacheControl: '31536000' });
        if (up.error) throw up.error;
        photo = V.sb.storage.from('flyers').getPublicUrl(path).data.publicUrl; F.saved = photo;
      }
      const flyer = { photo: photo || null, style, title, tagline, line, notes };
      const { error } = await V.sb.from('rides').update({ flyer }).eq('id', r.id); if (error) throw error;
      r.flyer = flyer; return true;
    } catch (e) { console.warn('flyer publish', e); return false; }
  }
  async function output(share) {
    const r = F.ride, b = $(share ? '#fl-share' : '#fl-save'), label = b.textContent; if (b.disabled) return;
    b.disabled = true; b.textContent = 'ONE MOMENT…'; tap();
    try {
      draw(C, F.img, F.o);
      const blob = await blobOf(C, 0.9), file = new File([blob], (F.o.title || r.name || 'ride').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '-flyer.jpg', { type: 'image/jpeg' });
      const pub = publish();   // runs alongside; sharing must not wait on the network
      const link = F.o.link; try { await navigator.clipboard?.writeText(link); } catch (_) {}
      let text = 'Tap to join: ' + link; try { text = V.eventText(r); } catch (_) {}
      if (share && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Ride invite: ' + (r.name || ''), text }); } catch (e) { if (!e || e.name !== 'AbortError') throw e; }
      } else {
        const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000);
        toast(share ? 'Flyer saved. The invite link is copied — paste it with the picture.' : 'Flyer saved to your downloads.', 3500);
      }
      if (await pub) $('#fl-hint').textContent = 'Invite link updated: it now shows this flyer.';
    } catch (e) { console.warn('flyer', e); toast('Couldn’t make the flyer. Try again.', 3000); }
    finally { b.disabled = false; b.textContent = label; }
  }
  $('#fl-share').onclick = () => output(true);
  $('#fl-save').onclick = () => output(false);

  // the share sheet's FLYER button opens the maker instead of sending the stock artwork straight out
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('[data-share="flyer"]'); if (!b || !S.ride) return; e.stopImmediatePropagation(); e.preventDefault(); tap(); open(S.ride); }, true);
})();
