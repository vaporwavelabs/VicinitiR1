/* ===== RIDANZA zoom guard: the app never gets stuck zoomed in =====
   Phone browsers on iPhone ignore "no zoom" in the page settings: a double tap or a pinch on the buttons zoomed the whole
   app in, and pinching back out landed on the map (which zooms itself), so there was no way back. Now:
     1. double-tap zoom is off everywhere (touch-action: manipulation, css/zoomguard.css);
     2. a pinch on anything but the map does not zoom the page (the map keeps its own pinch);
     3. text boxes are 16 px or larger, so typing never zooms in (iPhone zooms on smaller ones);
     4. SAFETY NET: if the page is zoomed anyway (and no one is typing), it is put back to normal by itself; if that does
        not take, a RESET VIEW button shows inside the zoomed view and does it on a tap. While zoomed, a pinch on the
        buttons is let through, so it can always be pinched back out too. */
(function () {
  'use strict';
  if (window.ZoomGuard) return;
  const meta = document.querySelector('meta[name=viewport]'), vv = window.visualViewport;
  const BASE = 'width=device-width,initial-scale=1,viewport-fit=cover', LOCK = BASE + ',maximum-scale=1,user-scalable=no';
  if (meta) meta.setAttribute('content', LOCK);
  const Z = window.ZoomGuard = { resets: 0, zoomed: false };
  const scale = () => (vv ? vv.scale : 1);
  const isZoomed = () => scale() > 1.02;
  const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
  const inMap = (t) => !!(t && t.closest && t.closest('#map, #mapwrap, .maplibregl-map'));

  // 2. no pinch-zoom of the page outside the map (Safari's gesture events, and two-finger moves)
  const block = (e) => { if (!isZoomed() && !inMap(e.target)) e.preventDefault(); };
  ['gesturestart', 'gesturechange'].forEach((n) => document.addEventListener(n, block, { passive: false }));
  document.addEventListener('touchmove', (e) => { if (e.touches && e.touches.length > 1) block(e); }, { passive: false });

  // 4. the safety net
  Z.reset = () => {
    Z.resets++;
    if (meta) { meta.setAttribute('content', BASE + ',maximum-scale=1.0001'); requestAnimationFrame(() => setTimeout(() => { meta.setAttribute('content', LOCK); try { window.scrollTo(0, 0); } catch (_) {} try { window.UI2 && UI2.fit && UI2.fit(); } catch (_) {} }, 60)); }
    else try { window.scrollTo(0, 0); } catch (_) {}
  };
  let btn = null;
  function place() {
    if (!btn || btn.hidden || !vv) return;
    const s = 1 / scale();   // the same size on screen however far it is zoomed
    btn.style.transform = `translate(${vv.pageLeft + vv.width / 2}px, ${vv.pageTop + 14 * s}px) translateX(-50%) scale(${s})`;
  }
  function showBtn() {
    if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.id = 'zg-reset'; btn.textContent = '⤢ RESET VIEW'; btn.setAttribute('aria-label', 'Reset the zoom to normal'); btn.hidden = true;
      // first tap: put the zoom back; still zoomed after that: reload the app (a reload always comes back at normal size,
      // and a ride in progress is picked up again)
      btn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); Z.reset(); setTimeout(() => { if (isZoomed()) { Z.reloaded = true; try { location.reload(); } catch (_) {} } else watch(); }, 900); }; document.body.appendChild(btn); }
    btn.hidden = false; place();
  }
  const hideBtn = () => { if (btn) btn.hidden = true; };
  let since = 0, tries = 0;
  function watch() {
    Z.zoomed = isZoomed();
    if (!Z.zoomed) { since = 0; tries = 0; hideBtn(); return; }
    if (typing()) { since = 0; return; }                         // zoomed while typing: wait until the keyboard is put away
    const now = Date.now(); if (!since) { since = now; return; }
    showBtn();                                                  // the way out is on screen at once
    if (now - since < 700) return;
    if (tries < 3) { tries++; Z.reset(); since = now; }
    place();
  }
  Z.watch = watch;
  if (vv) { vv.addEventListener('resize', watch); vv.addEventListener('scroll', () => { place(); watch(); }); }
  document.addEventListener('focusout', () => setTimeout(watch, 450));
  setInterval(watch, 1000);
})();
