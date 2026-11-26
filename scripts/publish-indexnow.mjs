import {readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const xml = readFileSync(resolve(root, 'sitemap.xml'), 'utf8');
const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
const host = 'getfiftn.com';
if (!urls.length || urls.some((url) => new URL(url).host !== host)) throw new Error('Sitemap must contain only getfiftn.com URLs.');
if (!process.argv.includes('--publish')) {
  console.log('Dry run; no requests sent. URLs to submit after deployment:', urls);
  console.log('Publish a verification key file, then run with INDEXNOW_KEY and --publish.');
} else {
  const key = process.env.INDEXNOW_KEY;
  if (!key || !/^[a-zA-Z0-9-]{8,128}$/.test(key)) throw new Error('Set INDEXNOW_KEY to a valid 8-128 character IndexNow key.');
  const keyLocation = `https://${host}/${key}.txt`;
  const verification = await fetch(keyLocation, {signal: AbortSignal.timeout(15000)});
  if (!verification.ok || (await verification.text()).trim() !== key) throw new Error('Deploy the matching public key file before submitting.');
  const liveSitemap = await fetch(`https://${host}/sitemap.xml`, {signal: AbortSignal.timeout(15000)});
  if (!liveSitemap.ok || (await liveSitemap.text()).trim() !== xml.trim()) throw new Error('Deploy the current sitemap before submitting.');
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({host, key, keyLocation, urlList: urls}),
    signal: AbortSignal.timeout(15000),
  });
  if (![200, 202].includes(response.status)) throw new Error(`IndexNow returned ${response.status}: ${await response.text()}`);
  console.log(`IndexNow accepted ${urls.length} URL(s), HTTP ${response.status}.`);
}
