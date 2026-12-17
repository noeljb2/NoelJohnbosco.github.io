#!/usr/bin/env node
// Version-stamps the stylesheet and every ES module that index.html loads.
//
// GitHub Pages serves files with a 10 minute browser cache. Without stamps, a
// visitor who loaded the site before a deploy can get the new index.html with
// the old site.css and scripts, which breaks any new section. Each URL gets
// ?v=<hash of the file>, and an import map rewrites the relative imports inside
// the modules, so a changed file always arrives with the page that needs it.
//
//   node tools/stamp.mjs          rewrite index.html
//   node tools/stamp.mjs --check  exit 1 if index.html is out of date
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const page = join(root, 'index.html');
const hash = p => createHash('sha256').update(readFileSync(join(root, p))).digest('hex').slice(0, 10);
const scripts = d => readdirSync(join(root, d)).filter(f => f.endsWith('.js')).sort().map(f => `${d}/${f}`);

const modules = [...scripts('assets/vendor'), ...scripts('assets/js')];
const stamped = Object.fromEntries([...modules, 'assets/css/site.css'].map(p => [p, `${p}?v=${hash(p)}`]));

const map = JSON.stringify({ imports: Object.fromEntries(modules.map(p => [`./${p}`, `./${stamped[p]}`])) }, null, 2);
const block = `<script type="importmap">\n${map.replace(/^/gm, '  ')}\n  </script>`;

const before = readFileSync(page, 'utf8');
let html = before.includes('<script type="importmap">')
  ? before.replace(/<script type="importmap">[\s\S]*?<\/script>/, block)
  // The map has to come before the first module fetch, preloads included.
  : before.replace(/( *)<link rel="modulepreload"/, (m, pad) => `${pad}${block}\n${m}`);
html = html.replace(/(href|src)="(assets\/(?:js|vendor|css)\/[^"?]+)(?:\?v=[^"]*)?"/g,
  (m, attr, p) => (stamped[p] ? `${attr}="${stamped[p]}"` : m));

if (process.argv.includes('--check')) {
  if (html !== before) { console.error('index.html is out of date: run node tools/stamp.mjs'); process.exit(1); }
  console.log('index.html stamps are current');
} else {
  writeFileSync(page, html);
  console.log(html === before ? 'index.html already current' : `stamped ${modules.length + 1} files in index.html`);
}
