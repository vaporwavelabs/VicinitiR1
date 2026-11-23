// Replays a position diagnostics file (Settings › SAVE DIAGNOSTICS FILE) through the app's own estimator with a stretch
// of its GPS fixes withheld, and reports how far the estimate was from the fixes it did not see.
//   node tests/replay.js <file.json> [fromSeconds toSeconds]      (default: every 60 s stretch of the recording)
const H = require('./_phone.js'), fs = require('fs');
(async () => {
  const f = process.argv[2]; if (!f) { console.log('usage: node tests/replay.js <file.json> [from to]'); process.exit(2); }
  const file = JSON.parse(fs.readFileSync(f, 'utf8')), fx = file.log.filter((e) => e[0] === 'f'), dur = fx.length ? (fx[fx.length - 1][1] - fx[0][1]) / 1000 : 0;
  console.log(fx.length + ' fixes over ' + Math.round(dur) + ' s');
  const { b, pg } = await H.open({ h: 844 });
  const spans = process.argv[3] ? [[+process.argv[3], +process.argv[4]]] : Array.from({ length: Math.max(0, Math.floor((dur - 30) / 60)) }, (_, i) => [30 + i * 60, 90 + i * 60]);
  for (const [a, z] of spans) {
    // the road to follow is the recording's own path (what the map or the riders ahead would have given)
    const r = await pg.evaluate(([file, a, z]) => { const line = file.log.filter((e) => e[0] === 'f' && e[2] != null).map((e) => [e[3], e[2]]); const out = {}; for (const [k, o] of [['straight on', null], ['along the road', { line, kind: 'road' }]]) { const x = Locate.replay(file, a, z, o); out[k] = x && { median: x.median, worst: x.worst, insideCircle: x.inside + '/' + x.n, speed: x.speed }; } return out; }, [file, a, z]);
    console.log(a + '–' + z + ' s withheld:', JSON.stringify(r));
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
