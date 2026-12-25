# Performance Review, December 2026

Scope: public site, Yalla Start public pages, cart and checkout, in `apps/web`. Base `7f5ae5c`. Decision 160. Status: **TESTED locally, not deployed**. Nothing here was measured on production or on a real device.

## 1. Summary

- **Text moves less on slow networks.** At 390 px on Slow 4G, `/privacy` goes from 0.080 to 0.008 and `/blog` from 0.046–0.084 to 0.022 (median layout shift, same-hour comparison).
- **Pages are lighter.** Arabic pages load 136 KB of fonts instead of 197 KB, English pages 87 KB. The Yalla Start sign-in page drops from 1,069 KB to 576 KB.
- **The first photo arrives sooner**, by 0.4 to 0.6 s on Slow 4G. The LCP number Chrome reports does not always show it (section 4).
- **Returning visitors stop re-downloading** the hero video and the photos in `public/`.
- **Not fixed:** every page is still rendered on each request, the wide-screen video is 6.6 MB, and four of ten pages reach a mobile Lighthouse score of 95.

## 2. Method

- Production build on `next start`, one machine, local PostgreSQL, demo data. The machine was shared with other jobs.
- **Lighthouse 13.9.1**, simulated throttling: four rounds, base and new build alternating, median reported. Median load was 10 for the base and 8 for the new build.
- **Slow 4G**: real throttling in Chromium (1.6 Mbps × 0.9, 562 ms), 390×844 at 3x and 1440×900, 3 to 12 loads per page.
- **Response time**: 100 sequential requests per path after 15 warm-up requests, load 4 to 9.
- Raw output stayed in the session scratch directory and is not in Git.

## 3. Lighthouse, before and after

| Mode    | Page              | Score       | LCP ms      | TBT ms    | Total KB    |
| ------- | ----------------- | ----------- | ----------- | --------- | ----------- |
| mobile  | `/`               | 73 → 87     | 2279 → 2541 | 952 → 391 | 2294 → 2247 |
| mobile  | `/en`             | 68.5 → 88   | 5605 → 2342 | 656 → 368 | 2291 → 2194 |
| mobile  | `/memberships`    | 91 → 94.5   | 2134 → 1753 | 338 → 272 | 513 → 452   |
| mobile  | plan page         | 89 → 93     | 2180 → 1720 | 418 → 316 | 510 → 449   |
| mobile  | `/location`       | 95.5 → 99   | 1904 → 1721 | 212 → 105 | 518 → 457   |
| mobile  | `/blog`           | 78.5 → 94   | 2035 → 1646 | 899 → 280 | 560 → 500   |
| mobile  | article           | 91 → 95     | 1185 → 1068 | 378 → 258 | 499 → 438   |
| mobile  | `/trial`          | 85.5 → 97   | 919 → 1004  | 601 → 198 | 483 → 422   |
| mobile  | `/online`         | 97 → 97.5   | 1538 → 1220 | 190 → 178 | 562 → 502   |
| mobile  | `/online/sign-in` | 75.5 → 94   | 5473 → 2954 | 236 → 107 | 1069 → 576  |
| desktop | `/`               | 94.5 → 100  | 794 → 704   | 164 → 12  | 3874 → 3814 |
| desktop | `/en`             | 97.5 → 99.5 | 811 → 812   | 120 → 22  | 3858 → 3748 |
| desktop | `/memberships`    | 100 → 100   | 706 → 630   | 46 → 22   | 592 → 531   |
| desktop | plan page         | 99.5 → 100  | 652 → 634   | 55 → 22   | 589 → 528   |
| desktop | `/location`       | 99 → 100    | 656 → 632   | 82 → 25   | 589 → 528   |
| desktop | `/blog`           | 99 → 100    | 704 → 653   | 54 → 22   | 728 → 667   |
| desktop | article           | 100 → 100   | 302 → 300   | 11 → 14   | 499 → 438   |
| desktop | `/trial`          | 100 → 100   | 288 → 324   | 23 → 36   | 491 → 430   |
| desktop | `/online`         | 100 → 99.5  | 364 → 396   | 6 → 62    | 561 → 501   |
| desktop | `/online/sign-in` | 99 → 100    | 1034 → 684  | 16 → 10   | 1069 → 576  |

- **Do not credit the score or TBT gain to these changes alone.** JavaScript size did not change, and the base ran at higher load. Scores of one page varied by up to 28 points between rounds. The size column does not depend on load.
- Accessibility is 100, and 98 on the two Yalla Start pages (skip link without a target). Best Practices is 100 everywhere.
- SEO is 100 with indexing open on seven of the eight pages measured. Sign-in scores 63 because it is deliberately `noindex`. `/blog` and the article were not measured that way: demo articles are hidden when indexing is open. With indexing closed, as in preview, scores are 63 to 69.

## 4. LCP: the number and what the visitor sees

Slow 4G, 390 px, median of 5 loads:

| Page           | Photo fully loaded, ms | LCP reported by Chrome, ms |
| -------------- | ---------------------- | -------------------------- |
| `/location`    | 3404 → 2769            | 3468 → 2836                |
| `/memberships` | 3308 → 2841            | 1964 → 2908                |
| `/blog`        | 3262 → 2827            | 1584 → 2880                |
| `/`            | 3710 → 3312            | 4192 → 6300                |

- **Before**, Next.js drew a blurred SVG preview, and Chrome often counted that preview as the largest content. The old LCP was flattering: the photo was not there yet.
- **Now** the preview is a plain thumbnail, so LCP waits for the real photo. The photo comes sooner but the reported figure is higher on two of these pages. Field LCP may rise for the same reason after release.
- **Home page:** in 3 of 5 loads (2 of 5 before) the background video replaced the poster as LCP, at about 6.5 s. The poster itself was painted at about 3.4 s. This is not solved.
- LCP is above 2.5 s on Slow 4G for every photo page.

## 5. Layout shift on Slow 4G

Medians at 390 px, with the range where loads differed:

| Page        | Before              | After                          |
| ----------- | ------------------- | ------------------------------ |
| `/privacy`  | 0.080 (up to 0.143) | 0.008 (0.093 in 3 of 12 loads) |
| `/location` | 0.004 to 0.112      | 0.003                          |
| `/blog`     | 0.046 to 0.084      | 0.022                          |
| Article     | 0.027               | 0.001                          |

Text wraps differently in the fallback font only when a paragraph sits exactly on a line break. That explains the remaining `/privacy` cases.

## 6. What changed

| Change                                                                                                                                                         | Task         | Guard                                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------- |
| Hero video imported from `src/assets/media`: hashed URL, cached for a year                                                                                     | ENG-090      | `quality-network.spec.ts`                         |
| Arabic fonts cut to common letters (134 to 72 KB for three weights); fallback fonts matched in width for Android and Linux; no Arabic preload on English pages | ENG-079      | `text-font.test.ts`, `quality-network.spec.ts`    |
| 16 JPEG files re-encoded at the same dimensions, two PNG files of 2.09 and 1.86 MB replaced by WebP of 0.16 and 0.24 MB                                        | EA-038       | `public-photos.test.ts` (300 KB limit)            |
| Photos in `/online/` were sent as `private, no-store`; now cached for a day                                                                                    | EA-038       | `quality-network.spec.ts`                         |
| First photo requested at high priority; portrait crop of the hero on phones; previews without the blur filter                                                  | —            | `quality-network.spec.ts`                         |
| Preview-only draft notice on `/blog` no longer pushes the topic links                                                                                          | ENG-079      | `quality-network.spec.ts`                         |
| Budgets tightened: JavaScript 650,000 to 620,000 B, CSS 150,000 to 108,000 B. New budgets for `/online`, sign-in, cart and checkout                            | PF-01, QA-09 | `quality-sweep.spec.ts`, `quality-online.spec.ts` |

Dark-theme screenshots before and after, at 390 and 1440: identical except the phone hero, which is sharper. The home, `/en`, memberships, `/online` and sign-in pages were compared.

## 7. Server response time

Local, p50 / p95 in ms, unchanged between builds:

| Path                 | p50 / p95 | Server CPU per request |
| -------------------- | --------- | ---------------------- |
| `/`                  | 45 / 63   | 53 ms                  |
| `/memberships`       | 29 / 43   | 33 ms                  |
| `/blog`              | 53 / 79   | 60 ms                  |
| `/checkout/one-year` | 27 / 37   | 27 ms                  |
| `/online`            | 17 / 29   | 20 ms                  |
| `/api/health`        | 2 / 7     | 3 ms                   |

At 53 ms of CPU, one core renders at most about 19 home pages per second. This is arithmetic, not a load test (ENG-033). Payment routes answered 404 because payments were off, so their real response time is not measured.

## 8. Findings with no change

- **JavaScript:** 588 KB uncompressed on the home page, of which about 503 KB is Next.js and React. No heavy library to remove.
- **Hero video:** re-encoding the 1920 file (6.63 MB) gave 6.04 MB with H.264 and 6.03 MB with AV1, with measurable quality loss. Not worth it.
- **Tracking scripts** load only after consent, and not at all without a provider.
- **MediaPipe** already loads on demand. EA-091 is only about the analyser's own code.

## 9. Proposals

| Proposal                                                    | Benefit                                            | Risk or condition                                                                                                   |
| ----------------------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Cache database reads with tags, cleared on publish (EA-058) | Less database work per page                        | A missed tag shows an old price. Start with articles and photos, not prices                                         |
| Static pages for the public site                            | Removes the 53 ms render                           | Conflicts with the per-request CSP nonce, theme and cart cookies. Next.js offers hash-based CSP, still experimental |
| Use the 1280 video up to larger screens (OD-084)            | 3.05 instead of 6.63 MB                            | Slightly softer picture. Owner decides                                                                              |
| Split the Yalla Start bundle                                | About 80 KB compressed less on landing and sign-in | In the Codex area; coordinate                                                                                       |
| Preload the sign-in background                              | Its LCP is about 4 s on Slow 4G                    | In the Codex area                                                                                                   |
| Fix the skip link on `/online`                              | Accessibility 98 to 100                            | In the Codex area                                                                                                   |
| Allow back/forward cache on public pages                    | Instant back button                                | `no-store` protects theme and cart state; both need checking first                                                  |
| Field measurement (ENG-018)                                 | The only proof of real speed                       | Privacy text and consent                                                                                            |

**Caddy:** no change is required. Hashed files already carry a one-year header and `encode zstd gzip` is on. Brotli needs a custom Caddy build and is not proposed.

## 10. Not verified

- Production, real phones, Safari and Firefox.
- The Android fallback on a device: widths come from the Noto Naskh Arabic file. Arial on Windows and Apple devices is not calibrated.
- The slow-network test needs DejaVu Sans. Whether the CI runner has it is unknown; without it, those five checks are skipped.
- Account and admin pages in Lighthouse. Cart and checkout have budgets but no Lighthouse run.
- Integration tests were not run; no database code changed.
