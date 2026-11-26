import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(resolve(root, name), 'utf8');
for (const [file, canonical] of [['index.html', 'https://getfiftn.com/'], ['download/index.html', 'https://getfiftn.com/download/']]) {
  test(`${file}: canonical and complete social cards`, () => {
    const html = read(file);
    assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1);
    assert.ok(html.includes(`rel="canonical" href="${canonical}"`));
    for (const property of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) assert.match(html, new RegExp(`(?:property|name)="${property}" content="[^"]+"`));
    assert.ok(html.includes('content="summary_large_image"'));
  });
}
test('One initial H1, meaningful images, and a 110-160 character description', () => {
  const html = read('index.html');
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  const description = html.match(/name="description" content="([^"]+)"/)[1];
  assert.ok(description.length >= 110 && description.length <= 160, description.length);
  for (const [img] of html.matchAll(/<img\b[^>]*>/g)) assert.match(img, /\balt="[^"]*"/);
  assert.match(html, /gameplay-rule.png" alt="FIFTN gameplay screenshot/);
});
test('Paragraphs stay within six sentences', () => {
  for (const [paragraph] of read('index.html').matchAll(/<p\b[^>]*>[\s\S]*?<\/p>/g)) {
    const text = paragraph.replace(/<[^>]+>/g, '').trim().replace(/section 3\.5/g, 'section 3-5');
    const sentences = text.match(/[.!?]+(?:\s|$)/g) || [];
    assert.ok(sentences.length <= 6, `Long paragraph (${sentences.length}): ${text}`);
  }
});
test('Organization JSON-LD uses the real brand and local logo', () => {
  const data = JSON.parse(read('index.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(data['@type'], 'Organization');
  assert.equal(data.name, 'FIFTN');
  assert.equal(data.url, 'https://getfiftn.com/');
  assert.ok(existsSync(resolve(root, new URL(data.logo).pathname.slice(1))));
});
test('Sitemap omits noindex pages and robots advertises it', () => {
  assert.ok(read('robots.txt').includes('Sitemap: https://getfiftn.com/sitemap.xml'));
  const xml = read('sitemap.xml');
  assert.deepEqual([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ['https://getfiftn.com/']);
  assert.match(xml, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);
  for (const page of ['download/index.html', 'qr/index.html']) assert.ok(read(page).includes('name="robots" content="noindex"'));
});
test('Social image is 1200 x 630', () => {
  const png = readFileSync(resolve(root, 'assets/social-card.png'));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
test('Hash navigation keeps one H1 and the demo stops after five spins', () => {
  const heading = (tagName) => ({tagName, childNodes: [], setAttribute() {}, append() {}, replaceWith(next) {this.owner.heading = next; next.owner = this.owner;}});
  const sections = ['home', 'terms', 'privacy'].map((route) => {
    const section = {dataset: {route}, hidden: route !== 'home', heading: heading(route === 'home' ? 'H1' : 'H2'), querySelector() {return this.heading;}};
    section.heading.owner = section;
    return section;
  });
  const ids = ['year', 'app', 'demo-wheel', 'demo-result', 'demo-spins-left', 'demo-download', 'spin'];
  const elements = Object.fromEntries(ids.map((id) => [id, {textContent: '', hidden: true, style: {setProperty() {}}, setAttribute() {}, removeAttribute() {}, focus() {}, addEventListener(event, fn) {this[event] = fn;}}]));
  const listeners = {};
  const document = {dispatchEvent() {}, querySelectorAll: (s) => s === '.route' ? sections : [], querySelector: () => elements.spin, getElementById: (id) => elements[id], createElement: (tag) => heading(tag.toUpperCase())};
  const window = {location: {hash: ''}, addEventListener: (event, fn) => listeners[event] = fn, scrollTo() {}, matchMedia: () => ({matches: true}), sessionStorage: {getItem: () => null, setItem() {}}};
  vm.runInNewContext(read('app.js'), {document, window, Event: class {}});
  for (const route of ['privacy', 'terms', 'home']) {
    window.location.hash = `#/${route}`;
    listeners.hashchange();
    assert.equal(sections.filter((s) => s.heading.tagName === 'H1').length, 1);
    assert.equal(sections.find((s) => !s.hidden).dataset.route, route);
  }
  for (let i = 0; i < 5; i++) elements.spin.click();
  assert.equal(elements['demo-spins-left'].textContent, '0 SPINS LEFT');
  assert.equal(elements['demo-download'].hidden, false);
  const last = elements['demo-result'].textContent;
  elements.spin.click();
  assert.equal(elements['demo-result'].textContent, last);
});
