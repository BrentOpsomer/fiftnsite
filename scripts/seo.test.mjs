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

// Run the actual inline script without browser navigation, network or real timers.
function downloadVisit({search = '?from=youtube', userAgent = 'iPhone', navigator = {},
  referrer = 'https://www.' + new URLSearchParams(search).get('from') + '.com/',
  visibilityState = 'visible', prerendering = false, focused = true, framed = false,
  performance = {getEntriesByType: () => [{type: 'navigate'}]}, send = () => Promise.resolve()} = {}) {
  const script = read('download/index.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  const requests = [], destinations = [], timers = new Map();
  const links = {ios: {}, android: {}};
  const image = {};
  const panel = {hidden: true, querySelector: () => image};
  const document = Object.assign(new EventTarget(), {
    referrer, visibilityState, prerendering, hasFocus: () => focused,
    querySelector: selector => selector === '[data-scan]' ? panel : links[selector.match(/'(\w+)'/)[1]],
  });
  const window = Object.assign(new EventTarget(), {
    document, navigator: {userAgent: 'Mozilla/5.0 (' + userAgent + ') AppleWebKit/605.1.15', ...navigator}, performance,
    top: framed ? {} : null, self: null,
    location: {search, replace: url => destinations.push(new URL(url))},
    fetch(url, options) {
      requests.push({url, options, body: JSON.parse(options.body)});
      return send();
    },
    setTimeout(fn, ms) { timers.set(fn, ms); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
  });
  vm.runInNewContext(script, {
    ...window, window, URL, URLSearchParams, addEventListener: window.addEventListener.bind(window),
  });
  window.dispatchEvent(new Event('DOMContentLoaded'));
  return {document, window, requests, destinations, links, panel, image, timers};
}

test('A hidden or prerendered visit waits for activation, then hands off only once', async () => {
  for (const prerendering of [false, true]) {
    const visit = downloadVisit({visibilityState: 'hidden', prerendering});
    assert.equal(visit.destinations.length, 0);
    assert.equal(visit.requests.length, 0);
    visit.document.visibilityState = 'visible';
    visit.document.dispatchEvent(new Event('visibilitychange'));
    if (prerendering) {
      assert.equal(visit.requests.length, 0);
      visit.document.prerendering = false;
      visit.document.dispatchEvent(new Event('prerenderingchange'));
    }
    visit.document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(setImmediate);
    assert.equal(visit.requests.length, 1);
    assert.equal(visit.destinations.length, 1);
    assert.equal(visit.destinations[0].searchParams.get('ct'), 'fiftn-youtube');
  }
});

test('A QR marker anywhere in via keeps the store campaign but never counts a second arrival', () => {
  for (const via of ['other&via=desktop-qr', 'desktop-qr&via=other', 'desktop-qr']) {
    const visit = downloadVisit({search: '?from=snapchat&via=' + via});
    assert.equal(visit.requests.length, 0);
    assert.equal(visit.destinations[0].searchParams.get('ct'), 'fiftn-snapchat');
  }
});

const channels = ['instagram', 'youtube', 'tiktok', 'facebook', 'snapchat'];
const apple = 'https://apps.apple.com/app/apple-store/id6758054820';
const play = 'https://play.google.com/store/apps/details?id=com.brentdeveloping.fiftn';

for (const channel of channels) {
  for (const userAgent of ['iPhone', 'Android']) {
    test(`${channel} on ${userAgent}: campaign, buttons and one anonymous arrival agree`, async () => {
      for (const raw of ['', '&clip=abcd12345678', '&clip=invalid', '&clip=abcd12345678&clip=111122223333']) {
        const clip = raw === '&clip=abcd12345678' ? 'abcd12345678' : null;
        const campaign = 'fiftn-' + channel + (clip ? '-' + clip : '');
        const search = '?from=' + channel + raw + '&utm_source=wrong&redirect=ignore&token=ignore';
        const visit = downloadVisit({userAgent, search, performance: {getEntriesByType: () => [{type: 'navigate'}]}});
        await new Promise(setImmediate);

        const referrer = `utm_source=${channel}&utm_medium=social&utm_campaign=${campaign}`;
        assert.equal(visit.links.ios.href, `${apple}?pt=128468428&ct=${campaign}&mt=8`);
        assert.equal(visit.links.android.href, play + '&referrer=' + encodeURIComponent(referrer));
        assert.equal(visit.destinations.length, 1);
        assert.equal(visit.destinations[0].href, visit.links[userAgent === 'iPhone' ? 'ios' : 'android'].href);
        assert.equal(visit.timers.size, 0);
        assert.equal(visit.requests.length, 1);
        const [{url, body, options}] = visit.requests;
        assert.equal(url, 'https://eu.i.posthog.com/i/v0/e/');
        assert.equal(options.method, 'POST');
        assert.equal(options.credentials, 'omit');
        assert.equal(options.referrerPolicy, 'no-referrer');
        assert.equal(options.keepalive, true);
        assert.match(options.headers['Content-Type'], /^text\/plain/);
        assert.deepEqual(Object.keys(body).sort(), ['api_key', 'distinct_id', 'event', 'properties']);
        assert.equal(body.event, 'social_link_open');
        assert.equal(body.distinct_id, 'download-link-' + channel);
        assert.deepEqual(body.properties, {
          channel, ...(clip ? {clip} : {}), opening_filter: 'browser-v2', origin_check: 'channel-v1', $user_agent: 'AppleWebKit', $process_person_profile: false, $geoip_disable: true,
        });
      }
    });
  }
}

test('Tagged URLs alone are not platform clicks; do not interrupt a store handoff', () => {
  for (const channel of channels) {
    const search = '?from=' + channel;
    for (const referrer of ['', 'not a URL', 'https://getfiftn.com/', 'https://not' + channel + '.com/',
      'https://' + channel + '.com.invalid/', 'http://' + channel + '.com/',
      'https://' + channel + '.com@invalid.example/', 'https://' + (channel === 'youtube' ? 'tiktok' : 'youtube') + '.com/']) {
      const visit = downloadVisit({search, referrer});
      assert.equal(visit.requests.length, 0, channel + ' ' + referrer);
      assert.equal(visit.destinations[0].searchParams.get('ct'), 'fiftn-' + channel);
    }
    for (const performance of [{}, {getEntriesByType: () => []}, {getEntriesByType: () => [{type: 'prerender'}]}]) {
      const visit = downloadVisit({search, performance});
      assert.equal(visit.requests.length, 0);
      assert.equal(visit.destinations.length, 1);
    }
  }
});

test('Matching social redirectors and Android app origins never transmit referrer details', () => {
  for (const [channel, referrer] of [
    ['instagram','https://l.instagram.com/?u=private-test'], ['facebook','https://lm.facebook.com/'],
    ['youtube','https://youtu.be/private-test'], ['tiktok','https://vm.tiktok.com/'],
    ['snapchat','https://www.snapchat.com/'], ['instagram','android-app://com.instagram.android/'],
    ['youtube','android-app://com.google.android.youtube/'], ['tiktok','android-app://com.zhiliaoapp.musically/'],
    ['facebook','android-app://com.facebook.katana/'], ['snapchat','android-app://com.snapchat.android/']
  ]) {
    const visit = downloadVisit({search:'?from=' + channel, referrer});
    assert.equal(visit.requests.length, 1);
    const {body, options} = visit.requests[0];
    assert.equal(body.properties.channel, channel);
    assert.equal(body.properties.origin_check, 'channel-v1');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.ok(!options.body.includes(referrer));
    assert.ok(!options.body.includes('private-test'));
  }
  assert.equal(downloadVisit({referrer:'android-app://com.instagram.android/'}).requests.length, 0);
});

test('Foreground browsers including in-app views send only a coarse family, never the device string', () => {
  for (const [ua, family] of [
    ['Mozilla/5.0 (Android; sensitive-model) AppleWebKit/537.36 Chrome/123.0 TikTok/1', 'Chrome'],
    ['Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148 Instagram 353', 'AppleWebKit'],
    ['Mozilla/5.0 (Windows NT 10.0; rv:113.0) Gecko/20100101 Firefox/113.0', 'Firefox']
  ]) {
    const {requests} = downloadVisit({navigator:{userAgent:ua}});
    assert.equal(requests.length, 1);
    assert.equal(requests[0].body.properties.$user_agent, family);
    assert.doesNotMatch(requests[0].options.body, /sensitive-model|Mozilla|605\.1|Windows NT/);
  }
});

test('All channels reject unattended or unidentified traffic without dropping store attribution', () => {
  for (const channel of channels) {
    for (const options of [{focused:false}, {framed:true}, {navigator:{userAgent:'iPhone'}},
      {userAgent:'iPhone Googlebot'}, {userAgent:'iPhone meta-externalagent'}, {userAgent:'iPhone HeadlessChrome'},
      {userAgent:'iPhone link-unfurl'}, {userAgent:'iPhone ByteSpider'}, {userAgent:'iPhone crawler'},
      {navigator:{webdriver:true}}, {search:'?from='+channel+'&test_click=1'}]) {
      const visit=downloadVisit({search:'?from='+channel,...options});
      assert.equal(visit.requests.length,0);
      assert.equal(visit.destinations[0].searchParams.get('ct'),'fiftn-'+channel);
    }
  }
  assert.equal(downloadVisit({navigator:{userAgent:'', vendor:'Apple'}}).requests.length,0);
});

test('No attribution for missing, unknown or ambiguous sources, even with a clip', () => {
  for (const query of ['', 'from=other', 'from=snapchat&from=instagram', 'from=youtube&from=youtube', 'utm_source=tiktok']) {
    for (const userAgent of ['Android', 'iPhone']) {
      const visit = downloadVisit({userAgent, search: '?' + query + '&clip=abcd12345678'});
      assert.equal(visit.requests.length, 0);
      assert.equal(visit.destinations[0].href, userAgent === 'Android' ? play : apple);
    }
  }
});

test('Social counter skips reloads, history, previews and opt-outs without blocking the store', () => {
  for (const options of [
    {performance: {getEntriesByType: () => [{type: 'reload'}]}},
    {performance: {getEntriesByType: () => [{type: 'back_forward'}]}},
    {performance: {navigation: {type: 1}}},
    {performance: {getEntriesByType: () => [], navigation: {type: 2}}},
    {userAgent: 'facebookexternalhit iPhone'}, {userAgent: 'SnapchatBot iPhone'},
    {navigator: {webdriver: true}}, {navigator: {doNotTrack: '1'}}, {navigator: {globalPrivacyControl: true}},
  ]) {
    const visit = downloadVisit(options);
    assert.equal(visit.requests.length, 0);
    assert.equal(visit.destinations[0].hostname, 'apps.apple.com');
  }
});

test('Blocked or failed collection still opens the store without a retry', async () => {
  for (const send of [
    () => { throw new Error('blocked'); },
    () => Promise.reject(new Error('offline')),
    () => Promise.resolve({ok: false, status: 503}),
  ]) {
    const visit = downloadVisit({userAgent: 'Android', send});
    await new Promise(setImmediate);
    assert.equal(visit.destinations.length, 1);
    assert.equal(visit.destinations[0].href, visit.links.android.href);
    assert.equal(visit.requests.length, 1);
    assert.equal(visit.timers.size, 0);
  }
});

test('A stalled request cannot hold the store, redirect twice or override manual navigation', async () => {
  for (const action of ['timeout', 'pagehide', 'click']) {
    let finish;
    const visit = downloadVisit({send: () => new Promise(resolve => { finish = resolve; })});
    assert.equal(visit.requests.length, 1);
    assert.equal(visit.destinations.length, 0);
    assert.equal(visit.timers.size, 1);
    const [[timeout, ms]] = visit.timers;
    assert.ok(ms > 0 && ms <= 200);
    if (action === 'click') {
      const event = new Event('click');
      Object.defineProperty(event, 'target', {value: {closest: () => visit.links.android}});
      visit.window.dispatchEvent(event);
    }
    if (action === 'pagehide') visit.window.dispatchEvent(new Event('pagehide'));
    timeout();
    assert.equal(visit.destinations.length, action === 'timeout' ? 1 : 0);
    finish();
    await new Promise(setImmediate);
    assert.equal(visit.destinations.length, action === 'timeout' ? 1 : 0);
    assert.equal(visit.requests.length, 1);
  }
});

test('Manual store choices keep clip tags and never show a QR that would lose the clip', () => {
  for (const userAgent of ['Macintosh', 'Unknown Mobile', 'Windows Phone Android', 'iPhone Android']) {
    const visit = downloadVisit({userAgent, search: '?from=tiktok&clip=12345abc6789'});
    assert.equal(visit.destinations.length, 0);
    assert.equal(visit.requests.length, 1);
    assert.equal(visit.image.src, undefined);
    assert.match(visit.links.ios.href, /ct=fiftn-tiktok-12345abc6789/);
    assert.match(visit.links.android.href, /utm_campaign%3Dfiftn-tiktok-12345abc6789/);
  }
});

test('Desktop QR uses only known channels; scan preserves the campaign without a second click', () => {
  for (const channel of [...channels, 'unknown']) {
    const known = channel !== 'unknown';
    const desktop = downloadVisit({userAgent: 'Macintosh', search: '?from=' + channel});
    assert.equal(desktop.destinations.length, 0);
    assert.equal(desktop.requests.length, known ? 1 : 0);
    assert.equal(desktop.image.src, '../assets/download-' + (known ? channel : 'direct') + '.svg');
    assert.ok(existsSync(resolve(root, 'download', desktop.image.src)));
    desktop.image.onload();
    assert.equal(desktop.panel.hidden, false);

    const search = '?' + (known ? 'from=' + channel + '&' : '') + 'via=desktop-qr';
    const ipad = downloadVisit({userAgent: 'Macintosh', navigator: {maxTouchPoints: 5}, search});
    const android = downloadVisit({userAgent: 'Android', search});
    assert.equal(ipad.destinations[0].hostname, 'apps.apple.com');
    assert.equal(ipad.destinations[0].searchParams.get('ct'), known ? 'fiftn-' + channel : null);
    assert.equal(android.destinations[0].hostname, 'play.google.com');
    const referrer = new URLSearchParams(android.destinations[0].searchParams.get('referrer'));
    assert.equal(referrer.get('utm_source'), known ? channel : null);
    assert.equal(ipad.requests.length + android.requests.length, 0);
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
