import {execFileSync} from 'node:child_process';
import {readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sources = ['index.html', 'app.js', 'styles.css', 'website-analytics.js', 'assets/gameplay-rule.png'];
let modified;
try {
  const dirty = execFileSync('git', ['status', '--porcelain', '--', ...sources], {cwd: root, encoding: 'utf8'}).trim();
  if (!dirty) modified = execFileSync('git', ['log', '-1', '--format=%cI', '--', ...sources], {cwd: root, encoding: 'utf8'}).trim();
} catch {
  // Source archives have no Git history; retain actual content modification dates.
}
if (!modified) modified = new Date(Math.max(...sources.map((path) => statSync(resolve(root, path)).mtimeMs))).toISOString();
const canonical = readFileSync(resolve(root, 'index.html'), 'utf8').match(/<link rel="canonical" href="([^"]+)"/)[1];
// Download and QR pages remain noindex and must not become sitemap entries.
writeFileSync(resolve(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>${canonical}</loc>
    <lastmod>${modified.slice(0, 10)}</lastmod>
  </url>
</urlset>
`);
console.log(`sitemap.xml: ${canonical}, last modified ${modified.slice(0, 10)}`);
