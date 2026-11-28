/* ===== RIDANZA error management =====
   Watches for things going wrong on this phone, fixes what it can by itself, and reports each problem (once, counted)
   to the project's app_errors table so it can be looked at without anyone sending screenshots.
     CAUGHT   script errors and promise failures in the page; server answers that are errors (5xx; and 4xx other than the
              everyday ones: a wrong password, an account that already exists, a sign-in being refreshed)
     HANDLED  a sign-in that expired: refreshed at once; a position the server refuses: dropped, nothing more sent to
              that ride (js/overwatch.js); location refused: the TURN ON LOCATION sheet (js/overwatch.js); the live
              link down: fetched instead and rebuilt (js/overwatch.js). Each report says what was done.
     REPORTED the kind of problem, a short message, where (the API path with ids taken out, or the script file and line),
              what was done about it, the app version, the phone type and screen. No positions, no messages, no
              passwords. The same problem is sent once per 10 minutes with a count, 20 reports an hour at most, kept on
              the phone while there is no signal. Only signed-in riders report. Settings › OVERWATCH lists the latest.
   Loaded before the app so that every server request passes through it. */
(function () {
  'use strict';
  if (window.AppErrors) return;
  const URL_SB = 'https://ylcklrqefdgrvophdacx.supabase.co', KEY = 'sb_publishable_ozxagwXFLK0sF90rfKX6wA_lKCFE-D5';
  const E = window.AppErrors = { seen: new Map(), queue: [], sent: 0, hour: [], recent: [] };
  try { E.queue = JSON.parse(localStorage.getItem('errQueue') || '[]') || []; } catch (_) {}
  const app = () => { try { return (document.querySelector('meta[name=app-version]') || {}).content || ''; } catch (_) { return ''; } };
  const device = () => { const u = navigator.userAgent; const m = /iPhone OS (\d+)_/.exec(u) || /Android (\d+)/.exec(u); const b = /CriOS/.test(u) ? 'Chrome' : /FxiOS/.test(u) ? 'Firefox' : /EdgiOS|Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Safari\//.test(u) ? 'Safari' : 'Browser';
    const home = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches); return ((/iPhone/.test(u) ? 'iPhone iOS ' : /Android/.test(u) ? 'Android ' : 'Desktop ') + (m ? m[1] : '') + ' ' + b + (home ? ' home-screen' : '')).slice(0, 60); };
  const screenNow = () => { try { return ((document.querySelector('.screen.active') || {}).dataset || {}).screen || ''; } catch (_) { return ''; } };
  const clip = (t, n) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, n);
  const keep = () => { try { localStorage.setItem('errQueue', JSON.stringify(E.queue.slice(-50))); } catch (_) {} };

  E.report = (kind, message, detail, handled) => {
    const k = kind + '|' + clip(message, 120) + '|' + clip(detail, 120), now = Date.now(), s = E.seen.get(k);
    { const msg = clip(message, 140), same = E.recent.find((x) => x.kind === kind && x.message === msg); if (same) { same.n++; same.at = now; if (handled) same.handled = handled; E.recent.sort((a, b) => b.at - a.at); } else { E.recent.unshift({ at: now, kind, message: msg, handled: handled || '', n: 1 }); E.recent.length = Math.min(E.recent.length, 12); } }
    if (s && now - s.at < 600000) { s.n++; return; }   // the same thing again within 10 minutes: counted, sent with the next report
    const row = { kind: clip(kind, 40), message: clip(message, 300), detail: clip(detail, 300), handled: clip(handled, 80) || null, n: 1 + (s ? s.n : 0), app: clip(app(), 20) || null, device: device(), screen: clip(screenNow(), 20) || null };
    E.seen.set(k, { at: now, n: 0 }); E.queue.push(row); if (E.queue.length > 50) E.queue.splice(0, E.queue.length - 50); keep();
  };
  // sent in small batches as the signed-in rider, straight to the table (not through the app's own request wrapper)
  let busy = false;
  E.flush = async () => {
    if (busy || !E.queue.length || navigator.onLine === false) return;
    const sb = window.__V && __V.sb; if (!sb || !sb.auth || !(__V.S && __V.S.user) || __V.S.demo) return;
    const now = Date.now(); E.hour = E.hour.filter((t) => now - t < 3600000); if (E.hour.length >= 20) return;
    busy = true;
    try {
      const { data } = await sb.auth.getSession(); const tok = data && data.session && data.session.access_token; if (!tok) return;
      const batch = E.queue.slice(0, Math.min(5, 20 - E.hour.length));
      const r = await raw(URL_SB + '/rest/v1/app_errors', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(batch) });
      if (r.ok) { E.queue.splice(0, batch.length); E.sent += batch.length; for (let i = 0; i < batch.length; i++) E.hour.push(now); keep(); }
    } catch (_) {} finally { busy = false; }
  };
  setInterval(() => { if (document.visibilityState === 'visible') E.flush(); }, 20000);
  addEventListener('online', () => E.flush());

  /* ---------- script errors ---------- */
  const noise = /ResizeObserver loop|Script error\.?$|NotAllowedError|AbortError|The operation was aborted|Load failed$|Failed to fetch$|NetworkError/i;
  addEventListener('error', (e) => { if (!e || !e.message || noise.test(e.message)) return; E.report('js_error', e.message, clip((e.filename || '').replace(/^.*\/(js|vendor)\//, '$1/'), 60) + ':' + (e.lineno || 0) + ':' + (e.colno || 0), ''); });
  addEventListener('unhandledrejection', (e) => { const r = e && e.reason, m = clip((r && (r.message || r.error_description)) || r, 200); if (!m || noise.test(m)) return; E.report('promise_error', m, clip(r && r.stack ? String(r.stack).split('\n')[1] : '', 120).replace(/^.*\/(js|vendor)\//, '$1/'), ''); });

  /* ---------- server answers ---------- */
  const raw = window.fetch.bind(window);
  const pathOf = (u) => { try { const x = new URL(u); return (x.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id') + (x.searchParams.get('select') ? '' : '')).slice(0, 80); } catch (_) { return ''; } };
  const everyday = (path, status, body) => (status === 401 && /\/auth\/v1\//.test(path)) || (status === 400 && /invalid_credentials|invalid_grant|refresh_token_not_found/.test(body)) || (status === 422 && /user_already_exists|email_exists/.test(body)) || (status === 429) || (status === 416);
  let refreshing = 0;
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input && input.url;
    const res = await raw(input, init);
    try {
      if (url && url.indexOf(URL_SB) === 0 && !res.ok && !/\/app_errors/.test(url)) {
        const path = pathOf(url), status = res.status; let body = ''; try { body = (await res.clone().text()).slice(0, 400); } catch (_) {}
        if (!everyday(path, status, body)) {
          let handled = '', msg = ''; try { const j = JSON.parse(body); msg = j.message || j.msg || j.error_description || j.error || ''; } catch (_) { msg = body; }
          // a sign-in that expired: refresh it now (the next request goes through)
          if ((status === 401 || /JWT expired|PGRST301|PGRST303/.test(body)) && Date.now() - refreshing > 30000 && window.__V && __V.sb) { refreshing = Date.now(); handled = 'sign-in refreshed'; try { __V.sb.auth.refreshSession().catch(() => {}); } catch (_) {} }
          else if (/\/rest\/v1\/positions/.test(path) && status === 403) handled = 'position dropped';
          E.report(status >= 500 ? 'server_error' : 'request_refused', status + ' ' + clip(msg, 200), (init && init.method || 'GET') + ' ' + path, handled);
        }
      }
    } catch (_) {}
    return res;
  };
})();
