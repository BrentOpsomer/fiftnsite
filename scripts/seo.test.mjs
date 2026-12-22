import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFileSync(resolve(root, name), 'utf8');
for (const [file, canonical] of [['index.html', 'https://getfiftn.com/'], ['download/index.html', 'https://getfiftn.com/download/']]) {
  test(`${file}: canonical and text-only social cards without the retired banner`, () => {
    const html = read(file);
    assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1);
    assert.ok(html.includes(`rel="canonical" href="${canonical}"`));
    for (const property of ['og:title', 'og:description', 'twitter:card', 'twitter:title', 'twitter:description']) assert.match(html, new RegExp(`(?:property|name)="${property}" content="[^"]+"`));
    assert.ok(html.includes('content="summary"'));
    assert.doesNotMatch(html, /social-card\.png|(?:property|name)="(?:og|twitter):image/);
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
test('The website no longer loads the retired analytics SDK or consent banner', () => {
  for (const file of ['index.html', 'download/index.html', 'qr/index.html', 'app.js', 'styles.css']) {
    assert.doesNotMatch(read(file), /heycatch\.ai|@heycatch\/sdk|website-analytics|analytics-banner|fiftn:demo-spin/i);
  }
  assert.equal(existsSync(resolve(root, 'website-analytics.js')), false);
  assert.match(read('qr/index.html'), /eu\.i\.posthog\.com/);
});

test('Social links send both mobile platforms to the right store campaign', () => {
  const script = read('download/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const channel of ['instagram', 'youtube', 'tiktok', 'facebook']) {
    for (const device of ['iPhone', 'Android']) {
      let destination;
      vm.runInNewContext(script, {
        URL, URLSearchParams, location: {search: `?from=${channel}`}, navigator: {userAgent: device},
        addEventListener() {}, window: {location: {replace(url) {destination = url;}}},
      });
      if (device === 'iPhone') {
        assert.equal(destination.hostname, 'apps.apple.com');
        assert.equal(destination.searchParams.get('ct'), `fiftn-${channel}`);
      } else {
        assert.equal(destination.hostname, 'play.google.com');
        const referrer = new URLSearchParams(destination.searchParams.get('referrer'));
        assert.equal(referrer.get('utm_source'), channel);
        assert.equal(referrer.get('utm_campaign'), `fiftn-${channel}`);
      }
    }
  }
});

test('Video-specific links keep store tags and anonymous clicks in sync', () => {
  const script=read('download/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  for(const userAgent of ['iPhone','Android']) for(const clip of ['abcd12345678','invalid']){
    let dest,event;
    vm.runInNewContext(script,{URL,URLSearchParams,navigator:{userAgent},
      location:{search:'?from=instagram&clip='+clip},addEventListener(){},document:{visibilityState:'visible'},
      window:{location:{replace(url){dest=url;}}},
      fetch:(_,opts)=>{event=JSON.parse(opts.body);return Promise.resolve();}});
    const expected=clip==='invalid'?'fiftn-instagram':'fiftn-instagram-'+clip;
    const campaign=dest.searchParams.get('ct')??new URLSearchParams(dest.searchParams.get('referrer')).get('utm_campaign');
    assert.equal(campaign,expected);
    assert.equal(event.properties.clip,clip==='invalid'?undefined:clip);
  }
});

test('Social counter records one tagged arrival, not a refresh, preview or store redirect', () => {
  const script = read('download/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  const events = [];
  function visit(channel, type = 'navigate', userAgent = 'iPhone') {
    let destination;
    vm.runInNewContext(script, {
      URL, URLSearchParams, location: {search: '?from=' + channel}, navigator: {userAgent},
      document: {visibilityState: 'visible'}, addEventListener() {},
      window: {performance: {getEntriesByType: () => [{type}]}, location: {replace(url) {destination = url;}}},
      fetch: (_, options) => {
        events.push({ ...JSON.parse(options.body), type:options.headers["Content-Type"], keep:options.keepalive });
        return Promise.resolve();
      },
    });
    assert.equal(destination.hostname, 'apps.apple.com');
  }
  for (const channel of ['instagram', 'youtube', 'tiktok', 'facebook']) visit(channel);
  visit('facebook', 'reload');
  visit('youtube', 'back_forward');
  visit('instagram', 'navigate', 'facebookexternalhit iPhone');
  visit('other');
  assert.deepEqual(events.map(e => e.properties.channel), ['instagram', 'youtube', 'tiktok', 'facebook']);
  assert.ok(events.every(e => e.event === 'social_link_open' && !e.properties.$process_person_profile));
  assert.ok(events.every(e => e.type.startsWith('text/plain') && e.keep === true));
});

test('Desktop QR uses only known channels; scan preserves the campaign without a second click', () => {
  const script = read('download/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const channel of ['instagram', 'youtube', 'tiktok', 'facebook', 'unknown']) {
    const known = channel !== 'unknown';
    const image = {};
    const panel = { hidden: true, querySelector: () => image };
    const links = {};
    const events = [];
    function open(userAgent, scan) {
      let destination;
      vm.runInNewContext(script, {
        URL, URLSearchParams, location:{search:'?from='+channel+(scan?'&via=desktop-qr':'')},
        navigator:{userAgent,maxTouchPoints:scan?5:0},
        document:{visibilityState:'visible',querySelector:key=>key==='[data-scan]'?panel:(links[key]={})},
        addEventListener(name,fn){if(name==='DOMContentLoaded')fn();},
        window:{location:{replace(url){destination=url;}}},
        fetch:async(_,opts)=>events.push(JSON.parse(opts.body)),
      });
      return destination;
    }
    assert.equal(open('Macintosh',false),undefined);
    assert.equal(image.src,'../assets/download-'+(known?channel:'direct')+'.svg');
    assert.ok(existsSync(resolve(root,'download',image.src)));
    image.onload();
    assert.equal(panel.hidden,false);
    const ipad=open('Macintosh',true);
    assert.equal(ipad.hostname,'apps.apple.com');
    assert.equal(ipad.searchParams.get('ct'),known?'fiftn-'+channel:null);
    const android=open('Android',true);
    assert.equal(new URLSearchParams(android.searchParams.get('referrer')).get('utm_source'),known?channel:null);
    assert.equal(events.length,known?1:0);
  }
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
  const document = {querySelectorAll: (s) => s === '.route' ? sections : [], querySelector: () => elements.spin, getElementById: (id) => elements[id], createElement: (tag) => heading(tag.toUpperCase())};
  const window = {location: {hash: ''}, addEventListener: (event, fn) => listeners[event] = fn, scrollTo() {}, matchMedia: () => ({matches: true}), sessionStorage: {getItem: () => null, setItem() {}}};
  vm.runInNewContext(read('app.js'), {document, window});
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
