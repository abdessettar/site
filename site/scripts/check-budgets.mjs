// Budget check on the built site (run in CI after `npm run build`): JavaScript per page, gzipped.
// Lighthouse scores, LCP and CLS are checked separately (Lighthouse CI, phase 4).
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const DIST = new URL('../dist/', import.meta.url).pathname;
const LIMIT = 100 * 1024;
const pages = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? pages(p) : f.endsWith('.html') ? [p] : []; });
const gz = (b) => gzipSync(b, { level: 9 }).length;
let worst = 0, fail = false;
for (const file of pages(DIST)) {
  const html = readFileSync(file, 'utf8');
  const seen = new Set();
  let total = 0;
  const visit = (src) => {   // a module and the modules it imports
    if (seen.has(src)) return; seen.add(src);
    const code = readFileSync(join(DIST, src));
    total += gz(code);
    for (const m of code.toString().matchAll(/(?:from|import)\s*["']\.?\/?([^"']+\.js)["']/g)) visit(join('_astro', m[1].replace(/^_astro\//, '')));
  };
  for (const m of html.matchAll(/<script[^>]*src="\/([^"]+\.js)"/g)) if (m[1].startsWith('_astro/')) visit(m[1]);
  for (const m of html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)) if (!/application\/(ld\+)?json/.test(m[0])) total += gz(m[1]);
  if (html.includes('/pagefind/pagefind-ui.js')) total += gz(readFileSync(join(DIST, 'pagefind/pagefind-ui.js')));
  worst = Math.max(worst, total);
  const rel = file.slice(DIST.length);
  if (total > LIMIT) { fail = true; console.error(`FAIL ${rel}: ${(total / 1024).toFixed(1)} KB gzipped JS > 100 KB`); }
  else if (process.argv.includes('-v')) console.log(`${(total / 1024).toFixed(1).padStart(6)} KB  ${rel}`);
}
console.log(`budgets: worst page ${(worst / 1024).toFixed(1)} KB gzipped JS (limit 100 KB)`);
process.exit(fail ? 1 : 0);
