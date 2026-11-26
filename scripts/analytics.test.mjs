import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnalyticsController, readChoice, CONSENT_KEY} from '../website-analytics.js';

const now = 1800000000000;
function fixture(initial) {
  const data = new Map(initial ? [[CONSENT_KEY, JSON.stringify({version: 1, choice: initial, at: now})]] : []);
  const calls = [];
  const sdk = {init: (config) => calls.push(['init', config]), optInCapturing: () => calls.push(['in']), optOutCapturing: () => calls.push(['out']), trackEvent: (...args) => calls.push(['event', ...args])};
  const storage = {getItem: (key) => data.get(key) || null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key)};
  let loads = 0;
  return {data, calls, storage, sdk, get loads() {return loads;}, controller: createAnalyticsController({storage, now: () => now, loadSDK: async () => {loads++; return sdk;}})};
}
test('No SDK import, initialization or capture before consent', async () => {
  const f = fixture();
  await f.controller.start();
  f.controller.track('store_link_clicked', {store: 'ios'});
  assert.equal(f.loads, 0);
  assert.deepEqual(f.calls, []);
});
test('Declining and returning with a refusal never load the SDK', async () => {
  const f = fixture();
  await f.controller.choose('denied');
  await f.controller.start();
  assert.equal(f.loads, 0);
  assert.equal(readChoice(f.storage, now), 'denied');
  const returning = fixture('denied');
  await returning.controller.start();
  assert.equal(returning.loads, 0);
});
test('Grant initializes with privacy settings, then allows explicit events', async () => {
  const f = fixture();
  await f.controller.choose('granted');
  const config = f.calls[0][1];
  assert.equal(config.persistence, 'memory');
  assert.equal(config.collectIp, false);
  assert.equal(config.autocapture, false);
  assert.equal(config.maskAllText, true);
  assert.equal(config.optOutCapturingByDefault, true);
  assert.equal(config.requestBatching, false);
  assert.equal(config.respectDnt, true);
  f.controller.track('store_link_clicked', {store: 'ios'});
  assert.deepEqual(f.calls.at(-1), ['event', 'store_link_clicked', {store: 'ios'}]);
});
test('Withdrawal blocks tracking and SDK beforeSend immediately', async () => {
  const f = fixture('granted');
  await f.controller.start();
  const beforeSend = f.calls[0][1].beforeSend;
  const event = {event: 'example'};
  assert.equal(beforeSend(event), event);
  await f.controller.choose('denied');
  const count = f.calls.length;
  f.controller.track('store_link_clicked', {store: 'ios'});
  assert.equal(f.calls.length, count);
  assert.equal(beforeSend(event), null);
  assert.deepEqual(f.calls.at(-1), ['out']);
});
test('Refusal during a pending SDK import prevents init and opt-in', async () => {
  const f = fixture();
  let resolve;
  const controller = createAnalyticsController({storage: f.storage, now: () => now, loadSDK: () => new Promise((done) => {resolve = done;})});
  const pending = controller.choose('granted');
  await controller.choose('denied');
  resolve(f.sdk);
  await pending;
  assert.deepEqual(f.calls, []);
});
test('Re-grant after withdrawal opts in without initializing twice', async () => {
  const f = fixture();
  await f.controller.choose('granted');
  await f.controller.choose('denied');
  await f.controller.choose('granted');
  assert.equal(f.calls.filter(([type]) => type === 'init').length, 1);
  assert.deepEqual(f.calls.at(-1), ['in']);
});
test('A refusal or cleared preference from another tab stops capture', async () => {
  const f = fixture('granted');
  await f.controller.start();
  f.data.clear();
  await f.controller.sync();
  assert.equal(f.controller.getChoice(), null);
  assert.deepEqual(f.calls.at(-1), ['out']);
});
test('Invalid, future and expired choices are not consent', () => {
  for (const value of ['{}', 'oops', JSON.stringify({version: 1, choice: 'granted', at: now + 1}), JSON.stringify({version: 1, choice: 'granted', at: now - 181 * 86400000})]) {
    assert.equal(readChoice({getItem: () => value}, now), null);
  }
});
test('CDN and storage failures do not break navigation or throw', async () => {
  const storage = {getItem() {throw Error('blocked');}, setItem() {throw Error('blocked');}, removeItem() {throw Error('blocked');}};
  const controller = createAnalyticsController({storage, now: () => now, loadSDK: async () => {throw Error('offline');}});
  await assert.doesNotReject(controller.choose('granted'));
  await assert.doesNotReject(controller.choose('denied'));
});
