// js/closure-time.js: a Caltrans closure is judged by its own times against the clock. No browser needed.
const CT = require('../js/closure-time.js');
const bad = [];
const want = (ok, what, got) => { if (!ok) bad.push(what); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  :: ' + JSON.stringify(got))); };
const H = 3600e3, MIN = 60e3;
// 2026-12-04 5:28 PM in San Diego (the time of the screenshot that showed the bug)
const at = (h, m, day = 4) => new Date(2026, 11, day, h, m).getTime();
const NOW = at(17, 28);

// the closure from the screenshot: I-805 at Telegraph Canyon Rd, full closure 3:01 AM – 5:01 AM tomorrow, not started
const i805 = { start: at(3, 1, 5), end: at(5, 1, 5), started: false, startedAt: null };
want(CT.state(i805, NOW) === 'upcoming', 'a closure starting at 3:01 AM is NOT in effect at 5:28 PM', CT.state(i805, NOW));
want(CT.expectedAt(i805, at(17, 43), NOW) === false, 'reaching it at 5:43 PM: not expected (it has not started)');
want(CT.expectedAt(i805, at(3, 30, 5), NOW) === true, 'reaching it at 3:30 AM tomorrow: expected, by its schedule');
want(/^Starts tomorrow 3:01 AM \(in 9 h 33 min\)/.test(CT.label(i805, NOW)), 'its label gives the day, the time and how long until it starts', CT.label(i805, NOW));

// reported in place (10-97) and before its end
const live = { start: at(16, 0), end: at(19, 0), started: true, startedAt: at(16, 12) };
want(CT.state(live, NOW) === 'closed', 'reported in place and before its end: closed');
want(CT.label(live, NOW) === 'In place now since 4:12 PM · reopens 7:00 PM (in 1 h 32 min)', 'closed label: since when, reopens when', CT.label(live, NOW));
want(CT.expectedAt(live, at(17, 40), NOW) === true, 'reaching it at 5:40 PM, before it reopens: expected');
want(CT.expectedAt(live, at(19, 30), NOW) === false, 'reaching it at 7:30 PM, after it reopens: not expected');

// scheduled window has started but nobody reported it in place
const sched = { start: at(17, 0), end: at(20, 0), started: false };
want(CT.state(sched, NOW) === 'scheduled', 'inside its window but not reported in place: scheduled (unconfirmed)');
want(CT.expectedAt(sched, NOW + 2 * MIN, NOW) === false, 'right now an unconfirmed closure is not called closed');
want(/not yet reported in place/.test(CT.label(sched, NOW)), 'scheduled label says it is not confirmed', CT.label(sched, NOW));

// window passed
const done = { start: at(9, 0), end: at(15, 0), started: false };
want(CT.state(done, NOW) === 'over', 'window over and never reported: over');
const overrun = { start: at(13, 0), end: at(17, 0), started: true };
want(CT.state(overrun, NOW) === 'overrun', 'reported in place, 28 min past its end, no "ended" report: still in place (overrun)');
want(/was due to reopen 5:00 PM \(28 min ago\)/.test(CT.label(overrun, NOW)), 'overrun label says it ran past its time', CT.label(overrun, NOW));
want(CT.state(overrun, at(19, 30)) === 'over', 'more than 2 hours past its end: no longer believed');
const forever = { start: at(8, 0), end: null, started: true };
want(CT.state(forever, NOW) === 'closed' && /no reopening time/.test(CT.label(forever, NOW)), 'no set end: closed, and says so');

// a months-long window nobody reported in place (found in the live feed: I-805, Jun 15 – Mar 2): a permit, not a closure
const permit = { start: at(4, 1, 15) - 172 * 24 * H, end: at(5, 1, 2) + 88 * 24 * H, started: false };
want(CT.state(permit, NOW) === 'unknown' && CT.expectedAt(permit, at(18, 0), NOW) === false, 'a months-long unreported window is not shown or counted', CT.state(permit, NOW));
const permitLive = Object.assign({}, permit, { started: true });
want(CT.state(permitLive, NOW) === 'closed', 'the same window once crews report it in place: closed');
// the server runs in UTC but speaks California time
const i805utc = { start: Date.UTC(2026, 11, 5, 11, 1), end: Date.UTC(2026, 11, 5, 13, 1), started: false };   // 3:01–5:01 AM Pacific
const tzLabel = CT.label(i805utc, Date.UTC(2026, 11, 5, 1, 28), 'America/Los_Angeles');   // seen at 5:28 PM Pacific
want(/^Starts tomorrow 3:01 AM/.test(tzLabel), 'with a time zone given, times are in that zone (server: Pacific, not UTC)', tzLabel);

// the phone's clock
want(CT.sync(Date.now(), Date.now(), Date.now()) === 0 && CT.offset() === 0, 'a phone clock that agrees with the server is left alone');
const t0 = Date.now(); CT.sync(t0 + 10 * MIN, t0, t0 + 400);
want(Math.abs(CT.offset() - (10 * MIN - 200)) < 50, 'a phone clock 10 minutes slow is corrected from the server time', CT.offset());
want(Math.abs(CT.now() - (Date.now() + 10 * MIN)) < 1000, 'ClosureTime.now() uses the corrected time');
CT.sync(t0 + 30e3, t0, t0 + 200);
want(CT.offset() === 0, 'a difference under a minute and a half is not "wrong"', CT.offset());
CT.sync(t0 + H, t0, t0 + 60e3);
want(CT.offset() === 0, 'a reply that took a minute is not trusted to set the clock', CT.offset());

if (bad.length) { console.log(bad.length + ' FAILED'); process.exitCode = 1; } else console.log('all closure-time checks passed');
