export const CONSENT_KEY = 'fiftn:website-analytics:v1';
const CONSENT_AGE = 180 * 24 * 60 * 60 * 1000;
const PROJECT_KEY = 'hck_pk_UQLpCsDKH_FAQouP6YpQzJDY38tKWk3L';
const SDK_URL = 'https://esm.sh/@heycatch/sdk@0.8.5';

export function readChoice(storage, now = Date.now()) {
  try {
    const value = JSON.parse(storage.getItem(CONSENT_KEY));
    if (value?.version !== 1 || !['granted', 'denied'].includes(value.choice)) return null;
    if (!Number.isFinite(value.at) || value.at <= 0 || value.at > now || now - value.at > CONSENT_AGE) return null;
    return value.choice;
  } catch { return null; }
}

export function createAnalyticsController({storage, loadSDK = async () => (await import(SDK_URL)).analytics, now = Date.now}) {
  let choice = readChoice(storage, now());
  let sdk;
  let loading;
  let initialized = false;
  let active = false;
  let revision = 0;

  async function activate() {
    const current = ++revision;
    if (choice !== 'granted') return;
    try {
      loading ??= loadSDK().catch((error) => { loading = undefined; throw error; });
      const client = await loading;
      if (current !== revision || choice !== 'granted') return;
      sdk = client;
      if (!initialized) {
        sdk.init({
          projectKey: PROJECT_KEY,
          install: {framework: 'web', agent: 'other'},
          persistence: 'memory',
          collectIp: false,
          autocapture: false,
          maskAllText: true,
          maskAllElementAttributes: true,
          optOutCapturingByDefault: true,
          requestBatching: false,
          respectDnt: true,
          beforeSend: (event) => choice === 'granted' && active ? event : null,
        });
        initialized = true;
      }
      active = true;
      sdk.optInCapturing();
    } catch {
      active = false;
      // Analytics must never block the demo, navigation or store links.
    }
  }

  function stop() {
    revision += 1;
    active = false;
    try { sdk?.optOutCapturing(); } catch {}
  }

  return {
    getChoice: () => choice,
    start: activate,
    choose(next) {
      if (!['granted', 'denied'].includes(next)) return Promise.resolve();
      choice = next;
      if (next === 'denied') stop();
      try { storage.setItem(CONSENT_KEY, JSON.stringify({version: 1, choice, at: now()})); }
      catch {
        // Remove an older grant if the new refusal cannot be persisted.
        if (next === 'denied') { try { storage.removeItem(CONSENT_KEY); } catch {} }
      }
      return next === 'granted' ? activate() : Promise.resolve();
    },
    sync() {
      choice = readChoice(storage, now());
      return choice === 'granted' ? activate() : (stop(), Promise.resolve());
    },
    track(event, properties) {
      if (!active || choice !== 'granted') return;
      try { sdk.trackEvent(event, properties); } catch {}
    },
  };
}

if (typeof document !== 'undefined') {
  // The preference is the only durable value this integration stores itself.
  let storage;
  try { storage = window.localStorage; } catch { storage = {getItem: () => null, setItem() {}, removeItem() {}}; }
  const controller = createAnalyticsController({storage});
  const banner = document.getElementById('website-analytics');
  const settings = document.querySelector('[data-analytics-settings]');
  const status = document.getElementById('website-analytics-status');
  function updateStatus() {
    status.textContent = controller.getChoice() === 'granted' ? 'Your current choice: allowed.' : controller.getChoice() === 'denied' ? 'Your current choice: declined.' : 'Analytics are off until you allow them.';
  }
  function open() {
    updateStatus();
    banner.hidden = false;
  }
  if (banner && settings) {
    settings.hidden = false;
    settings.addEventListener('click', () => { open(); document.getElementById('analytics-decline').focus(); });
    for (const [id, choice] of [['analytics-allow', 'granted'], ['analytics-decline', 'denied']]) {
      document.getElementById(id).addEventListener('click', () => {
        banner.hidden = true;
        void controller.choose(choice);
        settings.focus({preventScroll: true});
      });
    }
    if (!controller.getChoice()) open();
    else void controller.start();
    window.addEventListener('storage', (event) => {
      if (event.key === CONSENT_KEY || event.key === null) {
        void controller.sync();
        updateStatus();
        banner.hidden = !!controller.getChoice();
      }
    });
  }
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link) return;
    const url = new URL(link.href, window.location.href);
    const store = url.hostname === 'apps.apple.com' ? 'ios' : url.hostname === 'play.google.com' ? 'android' : null;
    if (store) controller.track('store_link_clicked', {store, page: window.location.pathname});
  });
  document.addEventListener('fiftn:demo-spin', () => controller.track('demo_spin', {page: window.location.pathname}));
}
