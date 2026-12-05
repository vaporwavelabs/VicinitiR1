/* ===== RIDANZA closure times =====
   One place that decides whether a Caltrans closure is in effect, from its own times and the clock, so the map,
   the spoken warnings, the trip summary and /api/hazards all agree. Used in the browser (window.ClosureTime)
   and by api/hazards.js (require).

   A closure (as /api/hazards sends it) carries:
     start, end   scheduled window, ms since 1970 (end null = no set end)
     started      Caltrans crews reported it in place (CHP 10-97); startedAt when
   Ended (10-98) and cancelled (10-22) closures never reach the app.

   State at a moment t:
     closed     reported in place, and t is before its scheduled end   → a road sign, a spoken warning
     overrun    reported in place, scheduled end passed under 2 h ago, no "ended" report yet → still shown, said as such
     scheduled  inside its scheduled window (a day or less) but nobody has reported it in place: unconfirmed, so
                shown faded, never spoken, never called "closed"
     unknown    a window longer than a day that nobody has reported in place: a permit window (Caltrans lists
                months-long ones), not a closure anyone can count on → not shown
     upcoming   starts later                                           → not on the map; only on a route you reach after it starts
     over       window passed (or overrun more than 2 h)               → dropped
   For a moment in the future (when the rider will reach it) only the schedule can be known, so a closure is
   expected there if t falls inside its window (or it is in place now with no end).

   The phone's clock can be wrong. ClosureTime.sync(serverMs, sentMs, gotMs) learns the offset from the server's
   own time on each /api/hazards answer; ClosureTime.now() is the corrected time used everywhere here. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClosureTime = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const MIN = 60e3, H = 60 * MIN;
  const OVERRUN = 2 * H;          // how long past its end a reported-in-place closure is still believed
  const MAX_AGE = 30 * MIN;       // closure data older than this is not shown at all
  const LONG = 24 * H;            // an unreported window longer than this says nothing about any given hour

  let offset = 0;                 // server time minus this phone's time, when they disagree by more than a minute and a half
  const now = () => Date.now() + offset;
  function sync(serverMs, sentMs, gotMs) {
    if (!Number.isFinite(serverMs) || !Number.isFinite(sentMs) || !Number.isFinite(gotMs) || gotMs < sentMs || gotMs - sentMs > 30e3) return offset;
    const off = serverMs - (sentMs + gotMs) / 2;   // the server's clock read halfway through the round trip
    offset = Math.abs(off) > 90e3 ? off : 0;
    return offset;
  }

  function state(c, t) {
    if (t == null) t = now();
    const start = c.start, end = c.end;
    if (c.started) {
      if (end == null || t < end) return 'closed';
      return t - end < OVERRUN ? 'overrun' : 'over';
    }
    if (start == null) return 'over';                  // no schedule and no report: nothing to go on
    if (t < start) return (end == null || end - start > LONG) ? 'unknown' : 'upcoming';
    if (end != null && t >= end) return 'over';
    return end == null || end - start > LONG ? 'unknown' : 'scheduled';
  }
  // is it expected to be in place when the rider gets there (at time `at`)?
  function expectedAt(c, at, t) {
    if (t == null) t = now();
    if (at <= t + 5 * MIN) { const s = state(c, t); return s === 'closed' || s === 'overrun'; }   // "now": only what crews have reported
    if (c.started && c.end == null) return true;
    if (c.start == null || c.end == null || (!c.started && c.end - c.start > LONG)) return false;
    return at >= c.start && at < c.end;
  }

  // the calendar day of a moment, in a time zone (the phone's own when none is given; the server passes California's)
  function day(ms, tz) {
    if (!tz) { const d = new Date(ms); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
    const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date(ms));
    const g = (k) => +p.find((x) => x.type === k).value;
    return g('year') * 10000 + g('month') * 100 + g('day');
  }
  // "3:01 AM", "tomorrow 3:01 AM", or "Sat, Dec 6 3:01 AM"
  function clock(ms, t, tz) {
    if (t == null) t = now();
    const o = tz ? { timeZone: tz } : {};
    const hm = new Date(ms).toLocaleTimeString('en-US', Object.assign({ hour: 'numeric', minute: '2-digit' }, o));
    const d = day(ms, tz), today = day(t, tz);
    if (d === today) return hm;
    let next = today; for (let k = 1; k <= 25 && next === today; k++) next = day(t + k * H, tz);   // the next calendar day, DST or not
    if (d === next) return 'tomorrow ' + hm;
    return new Date(ms).toLocaleDateString('en-US', Object.assign({ weekday: 'short', month: 'short', day: 'numeric' }, o)) + ' ' + hm;
  }
  function span(ms) {
    const m = Math.max(1, Math.round(ms / MIN));
    if (m < 60) return m + ' min';
    const h = Math.floor(m / 60), r = m % 60;
    return h + ' h' + (r ? ' ' + r + ' min' : '');
  }
  // one line saying where it stands right now
  function label(c, t, tz) {
    if (t == null) t = now();
    const s = state(c, t), clock2 = (ms) => clock(ms, t, tz);
    if (s === 'closed') return 'In place now' + (c.startedAt ? ' since ' + clock2(c.startedAt) : '') + (c.end != null ? ' · reopens ' + clock2(c.end) + ' (in ' + span(c.end - t) + ')' : ' · no reopening time given');
    if (s === 'overrun') return 'Still reported in place · was due to reopen ' + clock2(c.end) + ' (' + span(t - c.end) + ' ago)';
    if (s === 'scheduled') return 'Scheduled ' + clock2(c.start) + (c.end != null ? '–' + clock2(c.end) : '') + ' · not yet reported in place';
    if (s === 'upcoming') return 'Starts ' + clock2(c.start) + ' (in ' + span(c.start - t) + ')' + (c.end != null ? ' · until ' + clock2(c.end) : '');
    return 'Over';
  }

  return { state, expectedAt, label, clock, span, sync, now, offset: () => offset, MAX_AGE, OVERRUN };
});
