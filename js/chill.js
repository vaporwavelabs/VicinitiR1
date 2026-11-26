/* COLD AIR WHILE RIDING (2026-11-26)
   On a motorcycle the wind is the riding speed, so the air feels far colder than the thermometer says: 45 °F at 65 mph
   feels like about 33 °F. While riding, the air temperature where the rider is comes from Open-Meteo (free, no key)
   every 10 minutes, and the "feels like" at the speed being ridden is worked out (NWS wind chill, Weather.chill).
     - feels like 36 °F (2 °C) or colder: COLD AIR, once per session
     - feels like 28 °F (-2 °C) or colder, or air at freezing: COLD AIR · ICE RISK, once per session
   Nothing is said while standing still or walking, and nothing is sent anywhere but the temperature request. */
(function () {
  const V = window.__V; if (!V || !V.S) return;
  const S = V.S, C = window.Chill = { air: null, at: 0, feels: null, warned: new Set(), busy: false };
  const say = (t) => { try { V.say(t, { prio: 2 }); } catch (_) {} };
  const flash = (k, t, sub, ms) => { try { window.Signs && Signs.flash(k, t, sub, ms); } catch (_) {} };
  const km = () => S.units === 'kmh';
  const deg = (c) => (km() ? Math.round(c) + '°C' : Math.round(c * 9 / 5 + 32) + '°F');
  const spd = (kmh) => (km() ? Math.round(kmh) + ' km/h' : Math.round(kmh / 1.609) + ' mph');
  const riding = () => !!(S.startedAt || S.nav || document.body.classList.contains('riding'));
  let vAvg = 0, vT = 0;
  async function air() {
    const me = S.me; if (!me || me.lat == null || navigator.onLine === false || C.busy) return;
    if (Date.now() - C.at < 10 * 60e3 && C.near && Math.hypot(me.lat - C.near[0], me.lng - C.near[1]) < 0.1) return;
    C.busy = true;
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + me.lat.toFixed(3) + '&longitude=' + me.lng.toFixed(3) + '&current=temperature_2m');
      if (r.ok) { const j = await r.json(); const t = j && j.current && j.current.temperature_2m; if (typeof t === 'number') { C.air = t; C.at = Date.now(); C.near = [me.lat, me.lng]; } }
    } catch (_) {} finally { C.busy = false; }
  }
  function tick() {
    const me = S.me; if (!me || !riding()) return;
    const v = Math.max(0, (me.speed || 0) * 3.6), now = Date.now(), dt = vT ? Math.min(10, (now - vT) / 1000) : 0; vT = now;
    vAvg = vAvg ? vAvg + (v - vAvg) * Math.min(1, dt / 60) : v;   // a minute's average: a burst of speed is not the riding speed
    air();
    if (C.air == null || vAvg < 25) return;   // standing, walking, or crawling in traffic
    const W = window.Weather, f = W && W.chill ? W.chill(C.air, vAvg) : C.air; C.feels = f;
    if ((f <= -2 || C.air <= 0) && !C.warned.has('ice')) { C.warned.add('ice'); C.warned.add('cold');
      flash('ice', 'COLD AIR · ICE RISK', 'At ' + spd(vAvg) + ' it feels like ' + deg(f) + ' (' + deg(C.air) + ' air). Ice can form in the shade and on bridges: ease off, smooth inputs.', 10000);
      say('Cold air. At this speed it feels like ' + deg(f).replace('°F', ' degrees').replace('°C', ' degrees') + '. Ice risk in the shade and on bridges.'); return; }
    if (f <= 2 && !C.warned.has('cold')) { C.warned.add('cold');
      flash('cold', 'COLD AIR', 'At ' + spd(vAvg) + ' it feels like ' + deg(f) + ' (' + deg(C.air) + ' air). Layer up and close the vents.', 9000);
      say('Cold air. At this speed it feels like ' + deg(f).replace('°F', ' degrees').replace('°C', ' degrees') + '. Layer up.'); }
  }
  C.tick = tick; C.reset = () => { C.warned.clear(); vAvg = 0; vT = 0; };
  setInterval(tick, 5000);
})();
