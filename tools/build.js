// Builds the site that is served: a copy of the app in dist/ with its own scripts and style sheets minified (comments and
// spaces out, local names shortened). File names and addresses stay the same, so the service worker's list, the page
// and the tests work on both. Run by Vercel on every deploy (vercel.json: buildCommand); locally: `npm run build`.
// The source in js/ and css/ stays readable and is what the tests run against by default
// (VICINITI_ROOT=dist runs them against the built copy).
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const ROOT = path.join(__dirname, '..'), OUT = path.join(ROOT, 'dist');
const SKIP = new Set(['api', 'tests', 'db', 'tools', 'node_modules', 'dist', '.git', '.vercel', '.github', 'README.md', 'package.json', 'package-lock.json', 'requirements.txt', 'vercel.json', '.gitignore', '.vercelignore']);
const MINIFY_DIRS = new Set(['js', 'css']);   // vendor/ is minified already
let before = 0, after = 0;
function copy(src, dst, top) {
  const st = fs.statSync(src);
  if (st.isDirectory()) { fs.mkdirSync(dst, { recursive: true }); for (const f of fs.readdirSync(src)) { if (top && (SKIP.has(f) || f.startsWith('.'))) continue; copy(path.join(src, f), path.join(dst, f), false); } return; }
  const rel = path.relative(ROOT, src), dir = rel.split(path.sep)[0], ext = path.extname(src).slice(1);
  if ((MINIFY_DIRS.has(dir) && (ext === 'js' || ext === 'css')) || rel === 'sw.js') {
    const code = fs.readFileSync(src, 'utf8');
    const out = esbuild.transformSync(code, { loader: ext, minify: true, target: ext === 'js' ? 'es2020' : undefined, legalComments: 'none', charset: 'utf8' }).code;
    before += Buffer.byteLength(code); after += Buffer.byteLength(out);
    fs.writeFileSync(dst, out); return;
  }
  fs.copyFileSync(src, dst);
}
fs.rmSync(OUT, { recursive: true, force: true });
copy(ROOT, OUT, true);
console.log(`built dist/: scripts and styles ${(before / 1024).toFixed(0)} KB -> ${(after / 1024).toFixed(0)} KB (${Math.round((1 - after / before) * 100)}% smaller)`);
