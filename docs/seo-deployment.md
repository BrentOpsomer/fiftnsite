# SEO audit deployment follow-up

Report: https://app.heycatch.ai/audit/hck_pk_UQLpCsDKH_FAQouP6YpQzJDY38tKWk3L/seo
Snapshot: 26 November 2026, 56/100. The public report lists codes and recoverable
points, not individual current/max scores. It contains no separate action plan.

## Exact exposed baseline

Pillars: Authorship 1/5; Page clarity 9/17; Crawlability 11/20;
Quotability 8/10. These raw totals produce the displayed 56/100 overall score.
The values below are the report's **available points**, not current/max scores.

| Finding | Available points | Original evidence |
| --- | ---: | --- |
| a_org_schema | 2.0 | Organization missing |
| a_sameas | 2.0 | 0 sameAs links in Organization |
| c_h1_single | 2.0 | 0 of 1 pages; up to 3 H1s |
| c_meta_description | 2.0 | 0 of 1 indexable pages; 1 under 110 characters |
| c_paragraph_length | 2.0 | 0 of 1 indexable pages |
| c_social_cards | 1.0 | 0 of 1 pages |
| c_image_alt | 1.0 | 0 of 1 pages |
| t_https | 2.0 | HTTPS; Strict-Transport-Security header missing |
| t_canonical | 3.0 | 0 of 2 pages |
| t_sitemap_fresh | 2.0 | sitemap returns unreachable |
| t_robots | 1.0 | robots.txt returns 404 |
| t_security_headers | 1.0 | 0 of 4 response headers on homepage |
| g_structured_data | 1.0 | 0 of 1 pages |
| g_multimodal | 1.0 | 0 of 1 pages |

## Publish checks

1. Run `node scripts/build-seo.mjs` and `node --test scripts/seo.test.mjs`.
2. Publish using the existing GitHub Pages process.
3. Verify `/robots.txt` and `/sitemap.xml` return 200. Social previews intentionally
   use text-only metadata; the retired AI banner must not be referenced.
4. Validate the homepage JSON-LD in Google's Rich Results Test or Schema Markup
   Validator. Organization can be valid without an eligible rich result.

The sitemap uses the latest content commit date (or actual source modification
times for uncommitted/exported files), not the time the generator runs. It omits
the intentionally noindex download and QR pages. Hash routes are not separate
indexable pages.

## t_https: host/CDN configuration required

Keep GitHub Pages **Enforce HTTPS** enabled. Verify `http://getfiftn.com/` redirects
to `https://getfiftn.com/` rather than serving another copy. Add this response
header at a supported CDN/reverse proxy or another host:

```text
Strict-Transport-Security: max-age=31536000; includeSubDomains
```

Before enabling includeSubDomains, confirm all existing subdomains support HTTPS.
Static GitHub Pages files cannot set arbitrary response headers. An ignored
`_headers` file or HSTS meta tag would not fix this. No hosting/DNS changes made.

## t_security_headers: host/CDN configuration required

Add these HTTP response headers at the same layer:

```text
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
Referrer-Policy: strict-origin-when-cross-origin
```

The HTML referrer meta policy is a browser fallback, not an HTTP response header.
Start CSP in **Report-Only** mode as the audit requests. Starting policy to review:

```text
Content-Security-Policy-Report-Only: default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self' 'unsafe-inline' https://esm.sh; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://eu.i.posthog.com https://in.heycatch.ai; form-action 'none'
```

Choose a real reporting endpoint before enabling remote CSP reports. Review
reports for a week, including the existing QR tracking and mobile store
redirects, before tightening and enforcing the policy. The audit may continue
reporting CSP missing while it is report-only. Report-only CSP and frame-ancestors
cannot be implemented with a meta tag.

## a_sameas: verified profile URLs required

Add `sameAs` to Organization once the owner supplies real FIFTN-owned profile
URLs. The audit asks for at least three. Do not invent handles or substitute
personal/unrelated profiles to reach that count.

## t_sitemap_fresh: IndexNow after publication

`node scripts/publish-indexnow.mjs` is a dry run; it sends no requests.

Choose an 8-128 character alphanumeric/hyphen key, publish a root `<key>.txt` file
containing the key, and set `INDEXNOW_KEY` in the publishing environment. The key
is public ownership verification, not a private credential. After deployment:

```sh
node scripts/publish-indexnow.mjs --publish
```

The helper verifies the live key and sitemap before posting the URL list. Wire
it into the successful deployment step once that environment is configured.
No live IndexNow submission or deployment has been performed.

References:
- https://docs.github.com/en/pages/getting-started-with-github-pages/securing-your-github-pages-site-with-https
- https://www.indexnow.org/documentation
