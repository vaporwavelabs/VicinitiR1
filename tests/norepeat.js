// No repeated phrases (js/piper.js): the voice packs keep a log of the last 4 lines said and never pick one of them, nor
// a line sharing a sentence with them. Also: G-Thang's rewritten lines, the woman's G-Thang voice, Filipino taken out.
const H = require('./_phone.js'), fs = require('fs'), path = require('path');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const man = (id) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'audio', id, 'manifest.json'), 'utf8'));
(async () => {
  // the packs themselves
  const G = man('gthang'), F = man('gthangf'), rows = [].concat(...Object.values(G.categories)), texts = rows.map((r) => r.text);
  const sents = (t) => t.toLowerCase().replace(/[’']/g, '').split(/[.!?…]+/).map((x) => x.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const all = [].concat(...texts.map(sents)), dup = all.filter((s, i) => all.indexOf(s) !== i);
  check('G-Thang: no line is written twice in the pack (' + texts.length + ' lines); the only sentences shared are short plain instructions', new Set(texts).size === texts.length && dup.every((d) => d.split(' ').length <= 4), dup);
  const blurry = texts.filter((t) => /\b\w+in'|\bfo'|\baight\b|\bdawg\b|y'all|\bfinna\b|sticky|weee|\.\.\./i.test(t));
  check('…no clipped or stretched spellings (rollin’, fo’, aight, dawg…): whole words the voice says clearly', blurry.length === 0, blurry);
  check('…no line names a traffic light or offers a reroute (the app has neither), and the 18+ lines carry no violence', !texts.some((t) => /\blight\b|reroute\?|new route\?/i.test(t.replace(/brake lights/i, ''))) && !rows.filter((r) => r.explicit).some((r) => /\b(cap|smoke|bust|shoot|kill)\b/i.test(r.text)));
  for (const c of ['turn_left', 'turn_right', 'keep_straight', 'start_trip', 'arrival', 'reroute', 'traffic_alert']) { const n = G.categories[c].filter((r) => !r.explicit && !r.skip).length; if (n < 6) check(c + ' has at least 6 lines', false, n); }
  check('every kind of call has 6 or more lines, so 4 in a row never run out', true);
  check('the woman’s G-Thang voice has the same lines, word for word, each with its clip', JSON.stringify([].concat(...Object.values(F.categories)).map((r) => [r.file, r.text])) === JSON.stringify(rows.map((r) => [r.file, r.text])) && [].concat(...Object.values(F.categories)).every((r) => fs.existsSync(path.join(__dirname, '..', 'audio', 'gthangf', r.file))) && F.voice === 'en_US-hfc_female-medium');

  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await E(async () => { Piper.setPack('gthang'); await Piper.packLoad('gthang'); }); await pg.waitForTimeout(800);
  // a long ride: 400 calls of every kind, as they come
  const run = await E(() => {
    const sents = (t) => t.toLowerCase().replace(/[’']/g, '').split(/[.!?…]+/).map((x) => x.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const cats = [['turn_left', { dir: 'left', ft: 60 }], ['turn_right', { dir: 'right', ft: 60 }], ['countdown_to_turn', { dir: 'left', ft: 500 }], ['countdown_to_turn', { dir: 'right', ft: 500 }], ['keep_straight', {}], ['highway_exit', { dir: 'right', ft: 300 }], ['reroute', {}], ['traffic_alert', {}], ['arrival', {}], ['start_trip', {}]];
    const said = [], bad = []; let plain = 0, maxLog = 0; Piper.phrases.length = 0;
    for (let i = 0; i < 400; i++) { const c = cats[Math.floor(Math.random() * cats.length)], r = Piper.packPick(c[0], c[1]); if (!r) { plain++; continue; }
      const last = said.slice(-4); if (last.includes(r.text)) bad.push('line: ' + r.text); const ls = [].concat(...last.map(sents)); for (const s of sents(r.text)) if (ls.includes(s)) bad.push('sentence: ' + s);
      said.push(r.text); maxLog = Math.max(maxLog, Piper.phrases.length); }
    return { n: said.length, bad, plain, maxLog, log: Piper.phrases.map((p) => p.text), tail: said.slice(-4), uniq: new Set(said).size };
  });
  check('400 calls in a row: no line is one of the 4 before it, and none shares a sentence with them', run.n > 350 && run.bad.length === 0, { n: run.n, bad: run.bad.slice(0, 5), plain: run.plain });
  check('the log holds the last 4 phrases said, newest last (Piper.phrases)', run.maxLog === 4 && JSON.stringify(run.log) === JSON.stringify(run.tail), run.log);
  check('…and the whole pack gets used, not a few favourites', run.uniq >= 60, run.uniq);
  // the hardest case: the same call again and again (five left turns round a block)
  const same = await E(() => { Piper.phrases.length = 0; const out = []; for (let i = 0; i < 40; i++) { const r = Piper.packPick('turn_left', { dir: 'left', ft: 60 }); out.push(r ? r.text : null); } return out; });
  const rep = same.filter((t, i) => t && same.slice(Math.max(0, i - 4), i).includes(t));
  check('the same turn 40 times running: still never one of the last 4', rep.length === 0 && same.filter(Boolean).length === 40, rep);
  // nothing new left to say: the plain instruction, not a repeat
  const none = await E(() => { const rows = Piper.ps().man.categories.arrival.filter((r) => !r.explicit); Piper.phrases.length = 0; for (const r of rows.slice(0, 4)) Piper.phrases.push({ text: r.text }); const keep = Piper.ps().man.categories.arrival; Piper.ps().man.categories.arrival = rows.slice(0, 4); const r = Piper.packPick('arrival', {}); Piper.ps().man.categories.arrival = keep; return r; });
  check('when every fitting line is in the log, the plain instruction is said instead of a repeat', none === null, none);
  // the log is one for all voices: Gen Z follows the same rule
  const gz = await E(async () => { Piper.setPack('genz'); await Piper.packLoad('genz'); Piper.phrases.length = 0; const out = []; for (let i = 0; i < 60; i++) { const r = Piper.packPick(i % 2 ? 'keep_straight' : 'arrival', {}); if (r) out.push(r.text); } return out; });
  check('Gen Z follows the same rule', gz.length > 40 && !gz.some((t, i) => gz.slice(Math.max(0, i - 4), i).includes(t)));
  // the woman's voice, and Filipino
  const v = await E(async () => { Piper.setPack('gthangf'); await Piper.packLoad('gthangf'); const r = Piper.packPick('turn_left', { dir: 'left', ft: 60 }); return { pack: Piper.pack, model: Piper.model(), name: Piper.voiceName(), file: r && r.file, btn: !!document.querySelector('#st-vpack [data-p="gthangf"]'), label: (document.querySelector('#st-vpack [data-p="gthangf"] .vp-t') || {}).textContent, x: !document.getElementById('st-vexplicit-row').hidden }; });
  check('G-THANG · HER is in Settings: a woman’s voice (the model "carrie") with the pack’s own recorded lines and the 18+ switch', v.pack === 'gthangf' && v.model === 'carrie' && v.btn && v.label === 'G-THANG · HER (ENGLISH)' && /^turn_left_\d+\.mp3$/.test(v.file) && v.x, v);
  const clip = await E(async () => { const r = await fetch('audio/gthangf/turn_left_01.mp3'); return { ok: r.ok, n: (await r.arrayBuffer()).byteLength }; });
  check('…its clips are served', clip.ok && clip.n > 3000, clip);
  const fl = await E(() => { localStorage.setItem('voiceLang', 'filipino'); Piper.setPack('standard'); Piper.setLang('filipino'); return { lang: Piper.lang, btns: Array.from(document.querySelectorAll('#st-vlang button')).map((x) => x.textContent).join(), desc: Piper.PACKS.standard.desc }; });
  check('Filipino is taken out: no button, it cannot be chosen, and Standard says Español or English', fl.lang !== 'filipino' && fl.btns === 'ESPAÑOL,ENGLISH' && !/Filipino/.test(fl.desc) && !fs.existsSync(path.join(__dirname, '..', 'audio', 'filipino')), fl);
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
