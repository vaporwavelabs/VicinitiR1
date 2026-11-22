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
    let finished = false; const end = (t) => { if (finished) return; finished = true; clearTimeout(timer); done(t || undefined); };
    const timer = setTimeout(() => end(undefined), 25000);
    if (!(await load())) return end(undefined);
    try {
      box.hidden = false;
      if (C.widgets[where] != null) { try { window.turnstile.remove(C.widgets[where]); } catch (_) {} C.widgets[where] = null; box.innerHTML = ''; }
      C.widgets[where] = window.turnstile.render(box, { sitekey: KEY, theme: 'dark', size: 'flexible', appearance: 'interaction-only',
        callback: (t) => end(t), 'error-callback': () => end(undefined), 'timeout-callback': () => end(undefined) });
    } catch (_) { end(undefined); }
  });
  // what to tell the rider when Supabase refused for want of the check
  C.msg = (error) => (error && /captcha/i.test(String(error.message || error.code || '')) ? 'The security check didn’t finish. Wait for it to tick, then try again.' : null);
  if (C.on) setTimeout(load, 1500);   // have it ready by the time the form is filled in
})();
