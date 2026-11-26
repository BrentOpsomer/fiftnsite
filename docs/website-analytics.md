# Optional website analytics

Website only; the React Native app and its PostHog configuration are unchanged.

- Entry points: `index.html` and `download/index.html` load the local
  `website-analytics.js` module. That module imports the pinned HeyCatch SDK
  `https://esm.sh/@heycatch/sdk@0.8.5` **only after consent**.
- The versioned consent preference is stored for 180 days. No visitor identity
  is linked to Firebase, RevenueCat, emails or player names.
- SDK options: memory persistence, no stored IP/location, no automatic text,
  click/form capture, no request batching, Do Not Track respected.
- `beforeSend` and explicit event guards stop new events on withdrawal, including
  the race where a user declines while the SDK is still downloading.
- Home and desktop download footer: Analytics settings reopens the choice.
- Explicit events: `store_link_clicked` with ios/android and page path, and
  `demo_spin` with page path. These are clicks, not confirmed installs.
- Automatic pageview, pageleave and rage-click events remain SDK behavior after
  consent. No session replay, screen recording or user identity is enabled.
- Native app installations/purchases cannot be joined to website visitors by
  this integration. Memory persistence also means each page load is a new
  anonymous visitor; do not treat these as deduplicated returning-user counts.
- Mobile `/download/` store redirects remain immediate and unchanged. Direct
  QR/download opens can leave before analytics loads; we do not delay the
  redirect or bypass consent just to record them. `/qr/` legacy code is outside
  this integration and is unchanged.

For host/CDN CSP configuration, allow `https://esm.sh` in script-src and
`https://in.heycatch.ai` in connect-src, in addition to the existing QR endpoint.

Run `node --test scripts/analytics.test.mjs scripts/seo.test.mjs` and regenerate the sitemap before publishing.
Confirm the Website install in HeyCatch only after a consenting production test
visit has arrived; do not mark Web app or Mobile app installed.

Sources:
- https://docs.heycatch.ai/analytics/no-build-step-and-builders/
- https://docs.heycatch.ai/analytics/privacy-and-consent/
- https://docs.heycatch.ai/analytics/mobile-apps/
