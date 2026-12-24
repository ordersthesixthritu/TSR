/* Run after editing dist/app.js, content.js, seo.js, ritu.css or server/lib/pricing.js:  node dev/build.mjs
   1. copies the pricing engine from server/lib/pricing.js into dist/app.js, so bag and server use the same code
   2. raises the ?v= number in every page so browsers fetch the new files
   --check  only reports whether the pricing copy is in step (changes nothing) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = p => path.join(root, p);
const START = '/* PRICING ENGINE: copied from server/lib/pricing.js by dev/build.mjs. Do not edit here. */', END = '/* END PRICING ENGINE */';

const app = fs.readFileSync(file('dist/app.js'), 'utf8').replace(/\r\n/g, '\n');
const engine = fs.readFileSync(file('server/lib/pricing.js'), 'utf8').replace(/\r\n/g, '\n').replace(/^export /gm, '').trim();
const a = app.indexOf(START), b = app.indexOf(END);
if (a < 0 || b < a) throw new Error('Pricing markers are missing from dist/app.js');
const next = app.slice(0, a + START.length) + '\n' + engine + '\n' + app.slice(b);

if (process.argv.includes('--check')) {
  console.log(next === app ? 'Pricing engine in step' : 'Pricing engine OUT OF STEP: run node dev/build.mjs');
  process.exit(next === app ? 0 : 1);
}
fs.writeFileSync(file('dist/app.js'), next);

const pages = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? pages(path.join(d, e.name)) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []);
const ref = /(\/(?:app|content|seo)\.js|\/ritu\.css)\?v=(\d+)/g;
const all = [...pages(file('dist')), ...pages(file('server/pages'))].map(f => [f, fs.readFileSync(f, 'utf8')]).filter(([, t]) => t.search(ref) >= 0);
const version = Math.max(...all.flatMap(([, t]) => [...t.matchAll(ref)].map(m => +m[2]))) + 1;
all.forEach(([f, t]) => fs.writeFileSync(f, t.replace(ref, `$1?v=${version}`)));
console.log(`Pricing engine copied; ${all.length} pages now use version ${version}`);
