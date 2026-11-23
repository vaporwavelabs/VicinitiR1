/* ===== RIDANZA sign-up / sign-in bot check (Cloudflare Turnstile) =====
   Off until a site key is set in index.html (<meta name="turnstile-key" content="…">). With a key, every sign-in,
   sign-up, sign-in link and password reset first gets a one-time token from Turnstile and sends it along; Supabase
   checks it (Authentication › Attack Protection, where the SECRET key goes: never in this code).
   Most people see nothing, or a tick box once. If the check cannot be loaded, the attempt goes ahead without a token and
   Supabase's own answer is shown (when the check is required there, it says so). */
(function () {
  'use strict';
  if (window.Captcha) return;
  const meta = document.querySelector('meta[name="turnstile-key"]'), KEY = ((meta && meta.content) || '').trim();
  const C = window.Captcha = { key: KEY, on: !!KEY, widgets: {} };
  let lib = null;
  const load = () => lib || (lib = new Promise((ok) => {
    if (window.turnstile) return ok(true);
    const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
    s.onload = () => ok(!!window.turnstile); s.onerror = () => { lib = null; ok(false); }; document.head.appendChild(s);
  }));
  // where: 'li' (the log-in screen: sign in, sign-in link, forgot password) or 'su' (sign up). Resolves to a token, or undefined.
  C.get = (where) => new Promise(async (done) => {
    if (!C.on) return done(undefined);
    const box = document.getElementById('cap-' + where); if (!box) return done(undefined);
    C.got = false; C.err = '';
    let finished = false; const end = (t, why) => { if (finished) return; finished = true; clearTimeout(timer); C.got = !!t; if (!t) C.err = why || C.err || 'no answer'; done(t || undefined); };
    const timer = setTimeout(() => end(undefined, 'timed out'), 25000);
    if (!(await load())) return end(undefined, 'could not load');
    try {
      box.hidden = false;
      if (C.widgets[where] != null) { try { window.turnstile.remove(C.widgets[where]); } catch (_) {} C.widgets[where] = null; box.innerHTML = ''; }
      C.widgets[where] = window.turnstile.render(box, { sitekey: KEY, theme: 'dark', size: 'flexible', appearance: 'always',   // always shown, so the rider can see it working (or what it says is wrong)
        callback: (t) => end(t), 'error-callback': (code) => { end(undefined, 'error ' + (code || '?')); return true; }, 'timeout-callback': () => end(undefined, 'timed out'), 'unsupported-callback': () => end(undefined, 'browser not supported') });
    } catch (e) { end(undefined, 'error ' + String((e && e.message) || e).slice(0, 40)); }
  });
  // what to tell the rider when Supabase refused for want of the check
  // what to tell the rider when Supabase refused for want of the check: which side failed, and Cloudflare's own code,
  // so the cause can be found (110200 = this web address is not on the Turnstile widget's list of hostnames)
  C.msg = (error) => {
    if (!error || !/captcha/i.test(String(error.message || error.code || ''))) return null;
    if (C.got) return 'The security check passed here but the sign-in service turned it down (the Turnstile secret key saved in Supabase may not belong to this site key).';
    const why = C.err || 'no answer', host = /110200/.test(why) ? ' This web address is not on the Turnstile widget’s list of hostnames.' : '';
    return 'The security check didn’t finish (' + why + ').' + host + ' Wait for it to tick, then try again.';
  };
  if (C.on) setTimeout(load, 1500);   // have it ready by the time the form is filled in
})();
