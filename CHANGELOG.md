# Changelog — Masar Al-Abtal & AZM (`masar-fitness`)

All notable changes to this project are documented in this file.  
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).

---

## [Unreleased] — Quality gate (`claude/engineering-audit-v1`, not deployed)

Implemented and tested locally only.

### Fixed

- **Admin permissions status:** a rejected or unknown admin page returned 200 instead of 404 (`loading.tsx` removed again).
- **Page weight:** route-based CSS chunking (Decision 140) and system-page strings out of the full dictionaries.
- **Header layout shift:** text weight 500 preloaded and a metric-matched Latin fallback (Decision 152).
- **CI:** browser tests run in their own job with their own timeout.
- **`/online` link** is hidden while the platform is closed; invalid preview configuration no longer takes public pages down.
- Collapsed admin sidebar scrolls and its tooltip follows the link; floating chat no longer covers the quick buy bar; focus ring no longer depends on CSS file order.

### Added

- CSS order guard (`pnpm --filter @masar/web css:order`, in CI; `docs/CSS_ORDER.md`).

---

## [Unreleased] — Engineering Audit Batch 1 (`claude/engineering-audit-v1`, not deployed)

Implemented and tested locally only (fake payment provider, local PostgreSQL, simulated deploy script). Nothing in this entry has been deployed to staging or production, and nothing was exercised against Tabby/Tamara sandboxes or a real Docker host. Findings, deployment plan and rollback plan: `docs/audit/`.

### Security (review of 2026-12-23, `docs/engineering/SECURITY_REVIEW_2026-12.md`)

- **Order Link No Longer Opens the Health Account (EA-041):** the purchase cookie is now sealed by the server. Knowing an order link shows the order status but cannot create a Yalla Start session. Buyers with an older purchase cookie sign in by email.
- **All Yalla Start Sessions End at Deployment (Decision 149, migration `20261226150000_invalidate_online_sessions`):** every subscriber signs in by email once. Rows are marked, not deleted, and pending sign-in links keep working. The new code also refuses sessions issued by the previous version.
- **Instalment Webhook Body Limit (EA-044, partial):** Tabby and Tamara notifications are cut off at the size limit while being read. The client-address half is still open.
- **Yalla Start Content Editor (ENG-050):** saving or resetting the public page now needs `content.publish` instead of `content.write`, and writes an audit row naming the changed sections.
- **Sales Need a Data Key (ENG-069):** Yalla Start sales show as closed unless a valid `ONLINE_DATA_KEY` is set. Before, a sale without it created an order the buyer could not reach.
- **Support Link on Sign-In (ENG-068, partial):** for buyers who mistyped their email at purchase.
- **Action Coverage Test:** every server action and HTTP route outside the admin panel must be registered with its guard or a reason for being public.

### Fixed (brand hosts, Decision 144: EA-020, EA-021, EA-051, EA-077)

- **BREAKING for deployment, check first:** the app refuses to start in public production when `ONLINE_ENABLED=yes` and `YALLA_START_DOMAIN` is missing, malformed or equal to the `SITE_URL` host. The refusal happens after database migrations in the current `start.sh`. `deploy/lab/production-preflight.sh` now checks the variable; how to confirm it by hand is in `docs/DEPLOYMENT.md`. No migration in this change.
- **Unknown hosts and `www.`:** with a public `SITE_URL`, a page request for an unknown host is 404 and the club's `www.` redirects (308) to the club host. Only the device address stays open, for health and smoke checks, and no session is accepted there. `/api/` is unaffected.
- **Sessions are read on their own host only:** staff, member and partner sessions on the club host, Yalla Start sessions on the Yalla Start host. Members signed in to Yalla Start on the club host must sign in again once.
- **Post-payment return and sign-in link on the wrong host:** Moyasar, Tabby and Tamara return URLs now go to the configured host that holds the purchase cookie, and the e-mail sign-in link always uses the Yalla Start host. Origins come from `SITE_URL` and `YALLA_START_DOMAIN` only; request headers never enter a URL.
- **Yalla Start host served the whole club site:** it now serves only its own pages; club, admin, account, partner and store paths redirect to the club host, and staff, member and partner cookies are refused there. `robots.txt`, `sitemap.xml` and `llms.txt` are per host.
- **Suspended partner:** a new claim on a suspended partner's offer is refused; this includes customers who already took a code: the store answers "unavailable" and does not show it again.

### Fixed (database review: EA-020, EA-048, EA-049, ENG-077)

- **QR Voucher Lost on Re-order:** A member who asks again within the same period now gets the same voucher back. Vouchers issued before this change stay valid but cannot be shown again.
- **Access Days Edit Failed:** Changing the days of a Yalla Start program now creates a new product version. Existing buyers keep the days they bought.
- **Paused Partner:** Claims on offers of a paused partner, or outside the offer dates, are refused.
- **Database Backstops (migration `20261226130000_integrity_backstops`):** PostgreSQL now enforces the redemption cap and that a wallet balance never changes without a matching ledger entry. Run part A of `docs/audit/sql/integrity-detection.sql` before deploying it.
- **Connection Timeouts (EA-081, partial):** Statements and idle transactions are limited to 30 seconds in the application, workers and scripts. The payment reconciliation lock is exempt from the idle limit.

### Changed (deploy path, EA-019, EA-032, EA-034, EA-035, Decision 146)

Simulated Docker and local PostgreSQL only; not run on a real Docker host and not deployed. **Ship the `deploy/` files on their own before any migration** (deployment plan, step 4): under the script now on the server, shipping both together stops the site.

- **Migrations are a separate step before the container is replaced.** They run from the new image while the current site keeps serving; a failure aborts the deploy. `deploy/start.sh` only verifies the schema and creates it on an empty database.
- **No migration without a successful backup.** The only exception is an empty database with `--first-install-without-backup`.
- **`masar-app:previous` moves only after the new release is verified** (health, version, home page, schema). Status and history files, `deploy/deploy-status.sh`, `update.sh --dry-run`, and recovery of interrupted deploys.
- **Demo seed is off when provisioning** and refused on a database with real rows, or in production without an explicit second flag.
- **No default branch.** `update.sh` takes `BRANCH`, else the branch of `masar-update.service`, else refuses; the branch appears in the plan, log and status. A failed `git fetch` is recorded, and `--dry-run` writes no state.
- **If scripts and migrations arrive together**, the next cycle first puts `masar-app:previous` back in service, then completes the deploy (mandatory backup, migrate, switch) if a backup repository is configured. Otherwise the site stays on the previous release and the status names the remedy.
- `seed:demo` and `seed:demo-member` themselves refuse a database that has customers, unless `SEED_DEMO_DATA_ON_A_SERVER_I_CONFIRM_IS_NOT_PRODUCTION=yes`.
- **The old deploy script cannot come back to disk.** A branch head without `deploy/update-lib.sh` is refused even with `--force`, a rollback to an older release restores its image only, and `bootstrap.sh` refuses to run an old `update.sh`.
- Restoring an older snapshot over production now applies its missing migrations before the site starts.

### Security (EA-008, EA-009, Decision 147, migration `20261226100000_shared_rate_limits_partner_sessions`)

- **Shared authentication limiter:** customer OTP, Yalla Start sign-in links, partner PIN and staff sign-in now count attempts in PostgreSQL with a single atomic statement, survive restarts and fail closed. Subjects are stored as HMACs under `ADMIN_SECRET_KEY`, which customer and Yalla Start sign-in now also require. A missing key logs `auth.signing_key_missing` at startup, and visitors see "not available" instead of "too many attempts". No new environment variable.
- **Customer OTP:** wrong guesses are counted across re-issued codes. The tight limits apply to a phone from one address, with a wider cap on the phone alone, so knowing a member's number is not enough to lock them out from one address; reception can clear a lock from the customer page (new permission `customers.unlock_sign_in`, audited). Sends have per-phone and per-address daily caps, and responses no longer reveal whether a phone or email is registered. The new daily numbers are PROPOSED until the owner approves them.
- **Partner portal:** PINs use salted scrypt and are upgraded on the next successful sign-in. New PINs need 8 characters and cannot be repeated or sequential. Sessions can be revoked, sign-ins are audited, and admins can clear a lock or change a PIN. Existing partner sessions end once at deployment.
- **Webhook address (EA-044, partial):** the rate-limit key is the address written by the proxy, not one chosen by the sender.

### Fixed (ENG-040, EA-017, EA-047, EA-106, Decision 148)

- **Every paid order gets one receipt attempt path:** settlement inserts an `order_receipts` row in its own transaction, whichever route settled it (webhook, return page, Tabby/Tamara, wallet, periodic reconciliation). A new `masar-order-receipts` timer sends what the site did not. Manual payments still send no receipt, pending an owner decision.
- **No automatic resend after an ambiguous result:** the claim and attempt time are committed before sending. A timeout, a dropped connection or a crash goes to staff review; so does any 5xx reply, because the gateway may already have delivered. A 4xx reply or a refused connection is retried up to six times and then goes to review.
- **Yalla Start activation mail:** the delivery worker now sends the same sign-in mail as the sign-in form instead of a payload the mail receiver cannot read. Unconfigured targets no longer block it, and its timer is enabled by default (`--with-digital-delivery` is removed; the installer keeps a generic `optin-<flag>` mode). The mail now states the 15-minute validity and links to a fresh one. No target sends rows older than 24 hours. Not tried against a real mail provider.
- **Staff visibility:** message status on the order page, and an overview alert for undelivered messages from the last seven days. There is no resend button.
- Migration `20261226110000_customer_message_queue` adds a table and columns, and closes pending activation rows of enrollments older than 24 hours as `skipped`. Orders paid before it get no receipt row.

### Fixed (ENG-041)

- **Price change vs. new order deadlock:** the admin catalog product lock is now `FOR NO KEY UPDATE`, so it no longer blocks the `order_items` foreign-key check and a concurrent price change and order both commit. No migration.

### Fixed (EA-046, Decision 143, partial)

- **Club renewals start on the payment day and keep the remaining days (owner decision, 2026-12-23):** a renewal paid while a membership is current becomes active that day (club time), its end is extended by the days left, and the previous membership is closed in the same transaction. Renewals already stuck as `scheduled` count as active from their turn in the account page, store perks and admin; the opt-in worker `memberships:activate-scheduled` gives them a full term from the day it runs. A refunded renewal grants nothing and the membership it replaced becomes current again until its original end (proposed rule). An open provider reversal blocks irreversible dates, and a stuck reversed renewal counts for one fixed term only. The order page warns, before payment, that annual store perks stop when a shorter plan is bought (proposed copy). The account page and QR card now show the last included day, and store perks end at Riyadh midnight of `ends_on` (previously 27 hours later). `status.sh` warns when stuck renewals exist and the timer is off. Additive migration `20261226090000_membership_carried_days`. Report: `pnpm memberships:scheduled`.

### Added

- **Scheduled-job installer (EA-017, partial; not installed on any server):** `deploy/jobs/install.sh` (`--dry-run`, `--uninstall`) and `status.sh` for payment reconciliation, order expiry and tracking timers; a digital-delivery unit that stays disabled unless `--with-digital-delivery` is passed. Reconcile and expiry timers now use `OnCalendar` with `Persistent=true`. Inventory and operations: `docs/OPERATIONS_JOBS.md`.
- **Yalla Start Freeze (EA-006, Decision 138, migration `20261224120000_digital_enrollment_freezes`):** One freeze per enrollment, 7 or 14 days. Program screens and actions are blocked while frozen, the account page stays open, and the elapsed time (capped at the requested length) is added to `expires_at` on resume or automatically. Audited, visible to staff, enforced by database constraints. Legacy freeze requests neither block nor count.
- **Tabby/Tamara Inside the Payment Engine (EA-003, EA-095, Decision 139, migration `20261225090000_payment_attempt_resume_url`):** Every instalment session is a `payment_attempts` row and uses the same settlement, reconciliation, return-page sync and expiry protection as Moyasar. An open session blocks wallet and card payment of the same order with a visible notice, and the primary button resumes that session. Attempts that stay unreadable one hour past their deadline open a `stuck_pending` incident (Moyasar included). Optional Tabby webhook header authentication (`TABBY_WEBHOOK_HEADER_NAME`, `TABBY_WEBHOOK_HEADER_VALUE`). Starting a session now requires `PAYMENTS_MIN_PAYMENT_MINUTES`. Tamara capture is not implemented (EA-002), and no sandbox was used.
- **Customer Email at Club Checkout (Decision 141, migration `20261225100000_order_customer_email`):** The club checkout form now requires an email address. It is stored on the order (`orders.customer_email`, nullable for existing rows) and sent to Tabby and Tamara. Orders without an email can still be paid.
- **Instalment Payload Fields (EA-002, EA-003):** Tabby now receives `buyer_history.registered_since`; Tamara receives `shipping_amount`, `tax_amount`, `platform` and `is_mobile`. Tabby `shipping_address` and Tamara `risk_assessment` are still missing.

- **Health Screening Gate (EA-004, EA-005, Decision 142):** Yalla Start training, plan, workout logging and camera scans now require a completed health screening with no unresolved risk, enforced on the server. "Prefer not to answer", missing answers and a deleted profile all block. Everyone answers a sex question that is independent of the visual identity, and members who answer female get a pregnancy/postpartum question; both live inside the encrypted profile, so every existing member is asked once. Wording awaits owner approval. No migration.
- **Legacy Freeze Report (`pnpm online:legacy-freezes`):** Read-only owner command listing order reference, days, date and status of freezes requested under the old code.

### Fixed

- **Nutrition Targets on Default Data (EA-022, EA-030 partial, Decision 145):** Yalla Start calorie, protein and water targets now use only the member's own answers and latest recorded weight, through one domain function with input bounds. Missing or implausible input shows what to complete, or a specialist referral, instead of a number. The formula is unchanged. No migration.
- **Fabricated Meal Macros (EA-023):** Per-meal calories and protein were fixed shares of the daily target and are removed. Staff targets are now an explicit, audited override shown as such to members and never applied outside the range the formula can give for that member's sex and weight; values previously written on every admin save no longer reach members.
- **Assistant Guidance in Pregnancy (Decision 142):** The instant assistant no longer gives exercise-intensity advice for pregnancy; it states that training stops.
- **Tamara Auto-Authorise Race (`packages/payments/src/bnpl/tamara-verify.ts`, EA-002):** When Tamara authorises or captures an order between our read and our authorise call, any 4xx reply is now followed by a re-read and settles once. Previously only 409 was; other 4xx replies opened a false incident.

- **Referral Card Removed (ENG-011):** The member account promised free days and wallet credit that no code granted, and its share link pointed at a hard-coded hosting server. The card is gone; a guard test now rejects unknown literal hosts in `apps/web/src`.
- **Receipt Brand and Link (ENG-008):** Yalla Start receipts use the Yalla Start name and link to its sign-in page.
- **Duplicate Receipt (EA-106):** First closed for concurrent sends with an advisory lock; superseded by Decision 148 above.

- **Paid Session Content on the Public Page:** `/online` no longer sends session blocks and coaching details to the browser.
- **Instant Assistant Ignored Safety Answers (EA-024):** It no longer suggests exercises to uncleared members, or foods when an allergy, intolerance or unknown exclusion is recorded.
- **Body Scan Report Left in the Browser (part of EA-028):** The locally stored report is cleared on sign-out and profile deletion.
- **Pregnancy Stage in Admin Scans (part of EA-042):** Shown only to staff who can write reviews.
- **Wallet Debit Without Settlement (`server/wallet/pay-order.ts`, EA-001):** Paying an order from the wallet now locks the order first and rolls the debit back when settlement is refused; previously the debit was committed while the order stayed unpaid.
- **Wallet vs. Live Gateway Attempt (`server/wallet/pay-order.ts`, EA-013):** Wallet payment is refused while the order has a live `payment_attempts` row. Tabby/Tamara sessions are covered since they became attempts (EA-095).
- **Wallet Top-up Ledger Result (`server/payments/wallet-topup-settlement.ts`, EA-015):** A top-up is no longer marked settled when the ledger credit is refused; it stays `pending` and logs `wallet.topup_ledger_error`.
- **Admin Wallet Credit (`server/admin/actions/sales-wallet.ts`, EA-014):** Ledger entry and audit row are written in one transaction, duplicate submissions are idempotent via a form-issued request id, and fractional SAR amounts are rejected instead of rounded.
- **Store Eligibility & Admin Pulse (`server/store/eligibility.ts`, `server/admin/overview/empire-pulse.ts`, EA-020):** Yalla Start eligibility and admin counters now use the real active-enrollment condition (granted, not expired, paid order status) instead of `status = 'paid'`.
- **Migrations on an Empty Database (`packages/db/prisma/migrations`, EA-018):** Three indexes on tables created by later migrations moved from `20261213224500` to the new `20261224090000_late_table_hot_indexes`. Editing the applied migration is a documented one-time exception (`docs/DECISIONS.md` §130).
- **Audit Log Constraints (`20261224100000_audit_log_wallet_and_messaging`):** `audit_logs` now accepts the entity types and actors the code already writes (`wallet_account`, partner and digital entities, `system:messaging`, `cron:abandoned-recovery`). The order receipt itself now writes actor `system` with `data.source = "messaging"`, matching the release running in production (`79f2c9e`), so receipts do not depend on this migration.
- **Schema Drift (`20261224110000_align_wallet_partner_defaults`):** Dropped SQL-only column defaults on wallet, partner and OTP tables so the database matches `schema.prisma`.
- **Deploy Script (`deploy/update.sh`, EA-032/EA-034):** A failed build is no longer treated as deployed, `masar-app:previous` is only tagged from a healthy container, a failed health check triggers an automatic rollback and is not redeployed, build retries are capped at three, and a failed pre-migration backup aborts the deploy.
- **Partner Offer Cap (`packages/db/src/partners/store.ts`, EA-048):** `max_redemptions` is enforced under concurrency by locking the offer row.
- **Quality Gate (EA-031):** Lint and typecheck are green again; payment config tests updated to the post-v7.0.0 behaviour. Five web unit tests and `format:check` remain red in member-dashboard files not touched by this batch.

- **Plan Grid Selection (`components/plans/plan-grid.tsx`, decision 137):** The highlighted card and the filled yellow buy button now always follow the checked duration radio. Selection state moved from React state to one CSS `:has(:checked)` rule, so it is correct when a visitor picks a duration before hydration, after form restore, and with JavaScript disabled. Each card's button still buys that card's own plan.
- **Plan Grid Row Alignment (`plan-grid.module.css`):** From 48rem the cards share header/price/perks/actions rows through `subgrid`, so prices and buy buttons line up across cards. Phone layout unchanged.
- **Camera Loading State (`features/online/scan-camera.ts`):** The loading indicator now covers only the analysis-engine download, not the wait on the browser permission prompt, and a superseded request can no longer leave it stuck.
- **Mobile Regressions From the 14px Minimum (`features/online`, member shell):** The goal-journey track is a vertical stepper below 33rem, the six-item member tab bar fits at 320px without wrapping or overflow, and the landing readiness badge keeps `92%` on one line. The Latin wordmark line regains letter-spacing via `:lang(en)`.
- **Checkout Spec (`e2e/checkout.spec.ts`):** Add-on and coupon tests open the collapsed "additional options" disclosure introduced in `24cbdbc` before using it (stale spec, no product change).

### Security

- **Fail-Closed Preview Shortcuts (`server/preview-mode.ts`, EA-007):** Echoed OTP codes, free wallet top-ups, the demo member and the interactive partner voucher are no longer enabled merely because `SITE_INDEXABLE` is not `true`; they require loopback, a validated `CHECKOUT_PREVIEW`, or `ONLINE_PREVIEW=yes` on a preview database with payments off.
- **Atomic OTP Attempts (`packages/db/src/account/otp-session.ts`, EA-008):** Verification attempts are reserved in a single conditional `UPDATE`, and cooldown check plus issue run under an advisory lock. No per-IP or daily limit yet.
- **Partner Portal Session (`server/partner/session-token.ts`, `session.ts`, `throttle.ts`, EA-009):** Removed the hardcoded fallback signing key; sessions are signed with a key derived from `ADMIN_SECRET_KEY`, carry a signed 12-hour expiry, re-check `partner.active` on every read, and PIN sign-in is rate limited (5 per slug, 20 per IP per window).
- **No Unowned Domain in Outbound Links (`server/messaging/order-receipt.ts`, `server/admin/actions/abandoned.ts`, `server/wallet/actions.ts`, EA-010):** Receipt, cart-recovery and top-up return links are built from the validated `SITE_URL` only, with no hardcoded fallback host; guarded by `server/owned-domains.test.ts`.
- **Shared Partner Codes (`server/store/queries.ts`, EA-011):** Real shared discount codes are no longer serialized to every store visitor; they are returned only after an eligible claim.
- **BNPL Settlement Proof (`packages/payments/src/bnpl/*`, `server/payments/bnpl-runtime.ts`, `bnpl-settlement.ts`, EA-002/EA-003/EA-012):** Tabby payments are matched against our order before capture and settled only when the provider response shows a full capture with no refunds; Tamara orders are bound to our reference and total from Tamara's own API before authorisation; amounts are parsed textually into halalas; the Tamara notification JWT `exp` is checked when present.

### Changed

- **BNPL Webhook Status Codes:** Transient failures now answer `503` (Tabby unknown order: `404`) so the provider retries; permanent refusals answer `200` after opening a `payment_incidents` row and logging `payment.bnpl_incident`.
- **Partner Sessions Invalidated Once:** All existing partner sessions are rejected after deploy; the partner portal now requires `ADMIN_SECRET_KEY`.
- **Migration Lock Timeout:** New migrations use `lock_timeout = '60s'` (`docs/DECISIONS.md` §136).
- **CI Triggers (`.github/workflows/ci.yml`, EA-033):** CI also runs on pushes to `preview-v2` and `staging/**`. It reports status only; blocking deploys requires GitHub branch protection.
- **Deploy Environment (`deploy/compose.yml`, `deploy/.env.example`, EA-094):** `MESSAGING_WEBHOOK_URL`, `MESSAGING_WEBHOOK_TOKEN` and `TABBY_API_BASE` are now passed to the app container.
- **Docs:** `docs/PAYMENTS.md` describes live mode as the code enforces it since v7.0.0; `docs/DEPLOYMENT.md` documents automatic rollback, its limits and manual recovery after a failed migration.

### Added

- **`TABBY_API_BASE`:** Optional regional Tabby API base, restricted to `https://api.tabby.sa` (default, owner decision 139-A) or `https://api.tabby.ai`; any other value disables Tabby. The CSP checkout origin follows the same region.
- **Tests:** Unit and integration coverage for Tabby/Tamara verification and webhooks, wallet pay/top-up/admin credit, OTP sessions, partner claims and sessions, audit-log constraints, and store eligibility.
- **Audit Documents (`docs/audit/`):** Engineering audit register (99 findings), architecture, database, payment and UI/UX reviews, deployment plan, rollback plan, and a read-only wallet reconciliation query.

---

### Removed

- **Single-Card Plan Picker (decision 137):** `PlanPicker`, `DurationSwitch`, their styles, the phone "membership summary" bar strings (`plan.stickyLabel`, `plans.selection`, `plans.legend`) and the unused Yalla Start `landing-hero.tsx` with its CSS. `PlanCard` and `RollingPrice` stay for the admin plan preview.

### Tests

- Plan section unit tests and the `plan-picker*`, `sticky-bar`, `home-sections`, `pages`, `home-content` and `admin-catalog` browser specs rewritten for the card grid; new `plan-grid.dom.test.ts` applies the real stylesheet selector before and after hydration. Seven camera race tests added to `scan-camera.test.ts`. `public-text` snapshots regenerated after reviewing every diff (all changes predate release `79f2c9e`).

## [3.6.0] — 2026-12-03 (AZM UX Wave 3 — Sticky Mobile Subscribe CTA, Real Recovery Progress Bar & Upgraded Weight Chart)

### Added & Improved

- **Sticky Mobile Subscribe Bar (`features/online/landing.tsx`, `landing.css`):** Added a safe-area-aware Obsidian-Gold sticky bottom CTA bar on mobile (`<= 660px`) for instant 1-tap conversion on `/online`.
- **Real Data-Bound Recovery Bar (`digital-twin-hud.tsx`, `digital-twin-hud.module.css`):** Replaced the static `68%` `.hrvThumb` with a semantic, CSP-clean `<progress>` bar directly bound to `metrics.recoveryScore` (or `0` when awaiting morning check-in).
- **Upgraded Weight Trend Chart (`weight-chart.tsx`, `weight-chart.module.css`):** Added min/max kg range header, total weight-change delta badge, upper/lower reference gridlines, point tooltips, and start/end date axis labels.

---

## [3.5.0] — 2026-12-03 (AZM UX Wave 2 — Smart Survey Defaults, Non-Blocking Exit, Elevated Hydration & Coach Quick Chips)

### Changed & Improved

- **Frictionless Survey Defaults & Safe Editing (`survey-fields.tsx`, `survey.tsx`, `survey-actions.ts`):** Pre-filled smart Saudi daily time defaults (`07:00`, `23:00`, `08:00`, `14:00`, `20:00`), converted «أكمل لاحقًا» into a direct link so required fields never trap users, and preserved `surveyCompletedAt` when editing an already-completed profile so meal plans never disappear.
- **Zero-Scroll Hydration & Coach Quick Prompts (`member.tsx`, `shopping-and-coach.tsx`):** Elevated `GamificationBar` + instant `HydrationTracker` right after `NextActionHero` on `/online/today`, added `HydrationTracker` to `/online/plan`, anchored `#coach-desk`, and added 1-tap quick-question chips for the coach.

---

## [3.4.0] — 2026-12-03 (AZM UX Wave 1 — 30-Day Sessions, Optimistic Hydration & One-Thumb Gym-Floor Logger)

### Changed & Improved

- **30-Day Persistent Sessions & Activation Clarity (`server/online/auth.ts`, `features/online/activation.tsx`):** Extended AZM member session duration from 12 hours to 30 days (`720h`) to eliminate daily login friction, and added an actionable recovery message when an email client strips the activation `#token`.
- **Instant Optimistic Hydration & Protein (`features/online/hydration-tracker.tsx`, `server/online/engagement-actions.ts`):** Added `adjustHydrationAction` + client-side optimistic updates with subtle haptic feedback so `+1 كوب ماء` and `+25 جم بروتين` update in 0ms with zero page reload or scroll jump.
- **One-Thumb Gym-Floor SetLogger & Drift-Free Auto-Start RestTimer (`features/online/workout-tools.tsx`, `workout-player.tsx`, `server/online/twin-actions.ts`):** Upgraded `SetLogger` to optimistic instant saving, automatic weight/reps/RPE carry-forward from the previous set, `±2.5kg` / `±1 rep` steppers, and 1-tap RPE pills (`6–10`). Upgraded `RestTimer` to `Date.now()` deadline math (immune to phone screen lock) with automatic countdown start after each saved set, and elevated workout tools above phase cards.
- **Sports Science Honesty, Clinical Safety Gate & Mobile Tab Bar (`next-action-hero.tsx`, `digital-twin-hud.tsx`, `readiness-drawer.tsx`, `frame.tsx`, `member.tsx`):** Replaced fake `86%` recovery score before morning check-in with `"بانتظار فحص اليوم"`, removed repetitive daily consent checkbox in `ReadinessDrawer`, aligned `trainingNeedsReview` safety card copy, added icons to `OnlineMobileBar`, hid mobile bar in `/online/survey`, fixed RTL back arrow (`→`), and turned `/online/workout` into a ready-to-start preview when opened before clicking Start.

---

## [3.3.2] — 2026-12-02 (Fix AZM Hydration +1 Water / Protein Crash + Monorepo Raw SQL Audit)

### Fixed

- **AZM Daily Hydration Action (`apps/web/src/server/online/engagement-actions.ts`):** Removed non-existent `id` column from `INSERT INTO digital_hydration` (table uses composite primary key `(order_id, recorded_on)`), added `revalidatePath(returnTo)`, and added regression guard `engagement-actions.test.ts`. Audited all raw SQL queries and `/online` redirects across the monorepo — zero other schema mismatches found.

---

## [3.3.1] — 2026-12-02 (Reversible Evaluation Demo Seed & Clean Wipe Scripts)

### Added

- **Reversible Evaluation Seed & Wipe (`packages/db/prisma/{eval-fixtures,seed-eval,clean-eval}.ts`):** Added `pnpm db:seed:eval` (6 realistic Saudi customers with paid/pending orders across 10 days, an expiring-soon membership for the 14-day radar, funded SAR wallets, and 6 Saudi partners with live offers, 25 unique CSV codes, portal PINs, and GMV redemptions) and `pnpm db:seed:eval:clean` for 100% clean removal before production launch. Guarded against `SITE_INDEXABLE=true`.

---

## [3.3.0] — 2026-12-02 (Admin Panel Wave 2 — Unified Empire Pulse, Customer Wallet Management & Audited CSV Exports)

### Added

- **Unified Empire Pulse & Action Queue (`/admin`):** Added `EmpirePulseSection` (`server/admin/overview/empire-pulse.ts`, `components/admin/overview/empire-pulse.tsx`) streaming live parallel aggregations for **Wallet Float & Bonus Liability**, **Partner Ecosystem GMV**, **Active AZM Enrollments & Open Coach Tickets**, and **14-Day Expiring Memberships Radar**, plus a clickable Action Queue Strip (`ما يحتاج قرارًا الآن`).
- **Customer Wallet Management in `/admin/sales/customers/[id]`:** Integrated `CustomerWalletCard` showing real-time SAR balance, bonus balance, and recent `WalletLedgerEntry` history, plus an audited `creditCustomerWalletAction` (`server/admin/actions/sales-wallet.ts`) guarded by `orders.settle` with `idempotencyKey` and `audit_log` tracking.
- **Audited Financial CSV Exports:** Added formula-injection-safe UTF-8 BOM CSV exports at `/admin/sales/orders/export` (`orders.read`, PDPL-safe without raw phones) and `/admin/partners/export` (`promotions.read`, partner GMV settlement report), each recording an `audit_log` entry and sending `Cache-Control: private, no-store`.

---

## [3.2.0] — 2026-12-02 (Admin Panel Wave 1 — Obsidian-Gold Luxury Upgrade, Security/PDPL & Performance Hardening)

### Changed

- **Obsidian-Gold Design System (`app/admin/admin.css` & `components/admin/**`):** Aligned `/admin` dark tokens to Championship Gold (`#f5c518`) and obsidian surfaces (`#09090b / #131317 / #1a1a21`), applied `Alexandria` (`--a-font-display`) to executive greetings, KPI values, and chart totals, softened input focus rings, added `--a-sunken`table headers, and raised mobile touch controls to`2.75rem` (`44px`).
- **Unified CSS Tokens & Instant Skeleton (`online-admin.module.css`, `partner-admin.module.css`, `app/admin/(panel)/loading.tsx`):** Eliminated all undefined `--admin-*` variables and raw hex/rgba colors across `/admin/online` and `/admin/partners` for full Light/Dark WCAG AA compliance, and added a global panel `loading.tsx` skeleton.

### Fixed & Hardened

- **Partner Admin Security & Performance (`packages/db/src/partners/admin.ts`, `server/admin/actions/partners.ts`):** Moved partner actions under `server/admin/actions/`, added atomic `audit_log` writes for all 5 partner mutations, enforced `UUID`, `https://` URL, `<= 512KB` CSV size and `<= 5,000` batch limits, and replaced unbounded row fetches with SQL `_count` + `groupBy`.
- **AZM Admin Correctness & Saudi PDPL (`server/admin/actions/online.ts`, `server/admin/online/queries.ts`):** Fixed silent drop of `accessDays` on offer updates, masked subscriber emails by default (PDPL Art. 11), and memoized `programSchema.safeParse` + `_count` queries.
- **Expanded Automated Guards (`guard-coverage.test.ts`, `admin-tokens.test.ts`):** Closed blind spots so stray `"use server"` files in `server/admin/**` and raw colors in `app/admin/**/*.module.css` are automatically blocked in CI.

---

## [3.1.0] — 2026-12-02 (Partner Admin Console `/admin/partners`, CSV Code Uploader & Live DB Wiring for `/store` & `/partner`)

### Added

- **Admin Partner Management (`/admin/partners`):** Full CRUD for Saudi partners (`createPartnerAction`, `togglePartnerStatusAction`), exclusive offers (`createPartnerOfferAction`, `toggleOfferStatusAction`), and bulk CSV/paste unique-code uploader (`uploadOfferCodesAction` + `parsePartnerCodesCsv` into `partner_code_pool`), integrated into the Admin sidebar (`شركاء المتجر`) and guarded by `requireStaff`.
- **Live DB Storefront & Claim Engine (`/store`):** `loadStoreOfferCards` automatically renders active DB partner offers with category studio photography (gracefully falling back to the 6 curated showcase cards when no partner offers exist yet), and `claimStorePerkAction` verifies membership eligibility and issues atomic unique codes (`FOR UPDATE SKIP LOCKED`) or single-use `MASAR-PERK-...` QR vouchers.
- **Authenticated Partner Sales Portal (`/partner`):** Added HMAC-SHA256 `HttpOnly` partner session (`partner/session.ts`), `slug` + `PIN` sign-in (`signInPartnerAction`, `authenticatePartnerByPin`), live isolated GMV & redemptions (`loadPartnerPortalData`), and live PostgreSQL QR voucher redemption (`verifyPartnerVoucherAction`).

---

## [3.0.1] — 2026-12-02 (Studio-Grade Partner Perk Photography in `/store`)

### Added

- **6 Commercial Studio Perk Photographs (`apps/web/public/store/perk-{meals,coffee,nutrition,recovery,labs,apparel}.jpg`):** Wired optimized 16:9 Next.js `<Image>` headers with hover zoom, gradient scrim, and frosted obsidian-gold/cyan floating badges onto every partner perk card in `partner-store.tsx`.

---

## [3.0.0] — 2026-12-02 (Masar Partner Perks Store `/store`, Partner Sales Portal `/partner` & Migration #39)

### Added

- **Engineering ADR-008 ([docs/engineering/MASAR_PARTNER_STORE_ADR.md](docs/engineering/MASAR_PARTNER_STORE_ADR.md)):** Full architecture for Masar Partner Perks, GMV tracking, and Prepaid Voucher readiness.
- **Database Migration `#39` (`20261218090000_masar_partner_store`):** Added `partners`, `partner_offers`, `partner_code_pool`, and `partner_redemptions` with quota uniqueness (`offer_id, customer_id, period_key`) and GMV reporting (`reported_order_minor`).
- **Pure Partner Eligibility Engine (`packages/domain/src/partners/perks.ts`, `perks.test.ts`):** Deterministic eligibility checks (`any_active_member`, `active_club_member`, `active_azm_member`, `vip_annual`) and ISO weekly/monthly quota keys.
- **Transactional Partner DB Adapters (`packages/db/src/partners/store.ts`):** Atomic `FOR UPDATE SKIP LOCKED` unique-code claims, single-use SHA-256 QR voucher redemption, and isolated partner GMV metrics.
- **Masar Store (`/store`) & Partner Portal (`/partner`):** Luxury category-filtered partner perks storefront (`components/store/partner-store.tsx`), header navigation link (`المتجر`), and Partner Sales & Cashier QR Verification portal (`components/partner/partner-portal.tsx`).

---

## [2.9.2] — 2026-12-02 (Checkout Typographic Harmony & Input Baseline Alignment)

### Fixed

- **Checkout Input Baseline & Typography (`details-form.tsx`, `fields.module.css`, `payment-method-picker.module.css`):** Moved field hint text below `<input>` so the 2-column Name & Mobile inputs align on the exact same horizontal baseline; harmonized step headings (`1.0625rem` IBM Plex Sans Arabic semi-bold), field labels (`0.9375rem`), hints (`0.875rem`), and inline confirmation total (`1.35rem`) to eliminate oversized/mismatched weights.

---

## [2.9.1] — 2026-12-02 (iOS Safari / Mobile Viewport Horizontal Lock & `/account` 3×2 Mobile Nav Grid)

### Fixed

- **iOS Safari & Android Horizontal Wobble Lock (`globals.css`):** Enforced `max-width: 100%`, `overflow-x: clip`, `overscroll-behavior-x: none` on `html` & `body`, `touch-action: pan-y` on `body`, and `overflow-x: clip` on `main` to permanently eliminate horizontal touch rubber-banding on real phones.
- **`/account` Mobile Nav Grid (`member-portal.module.css`):** Converted `.navDock` to a clean `3×2` grid below `44rem`, eliminating the `-12px` horizontal overflow on `375px` viewports (`0` overflowing elements across `/`, `/online`, `/checkout/one-year`, and `/account`).

---

## [2.9.0] — 2026-12-02 (Stripe × Apple Luxury Checkout Polish — `/checkout/[slug]`)

### Changed

- **Checkout Visual & Conversion Architecture (`checkout/[slug]/page.module.css`, `checkout-steps.module.css`, `quote-summary.module.css`, `payment-method-picker.module.css`, `fields.module.css`):** Upgraded the checkout flow with a sculpted glass Stepper Rail (glowing active step dot), Sticky Obsidian-Gold Executive Receipt Card with top horizon glow & specular hairline, layered tactile Payment Method cards with hover lift, and luminous focus-ring inputs with tighter above-the-fold layout balance.

---

## [2.8.0] — 2026-12-02 (Equinox × Apple Wallet Member Portal Redesign — `/account`)

### Changed

- **Executive Member Cockpit (`/account` — `member-portal.tsx`, `member-portal.module.css`, `member-wallet-card.module.css`):** Replaced the flat vertical stack and awkward sidebar with a full-width Executive Identity Header (gold monogram avatar, masked phone, inline preview pill, direct **`عَزْم`** portal shortcut), horizontal segmented glass Nav Dock, asymmetric 2-column Luxury Bento Hero combining a Black-Titanium VIP Membership + integrated **Digital QR Gate Pass** side-by-side with the **Obsidian-Gold Masar Wallet Card**, and a 3-column interactive Command Deck.

---

## [2.7.0] — 2026-12-02 (Customer OTP Auth & Closed-Loop Wallet Ledger Foundation — Migration #38)

### Added

- **Engineering ADR-007 ([docs/engineering/WALLET_AND_CUSTOMER_OTP_ADR.md](docs/engineering/WALLET_AND_CUSTOMER_OTP_ADR.md)):** Full SAMA/ZATCA regulatory & bank-grade ledger blueprint.
- **Database Migration `#38` (`20261217090000_customer_otp_and_wallet_ledger`):** Added `customer_otp_challenges`, `customer_sessions`, `wallet_accounts`, `wallet_ledger_entries`, and `wallet_topups` with non-negative `CHECK` constraints, `UNIQUE` idempotency/payment guards, and PostgreSQL immutability triggers (`wallet_accounts_forbid_delete`, `wallet_ledger_forbid_mutation`).
- **Pure Wallet Domain (`packages/domain/src/wallet/wallet.ts`, `wallet.test.ts`):** Closed-loop SAR top-up bounds (`50–5,000 SAR`), preset tiers, and bonus-first atomic debit planner.
- **Transactional DB Adapters (`packages/db/src/wallet/ledger.ts`, `packages/db/src/account/otp-session.ts`):** Atomic `FOR UPDATE` credit/debit with `idempotencyKey` replay + SHA-256 constant-time OTP challenge & 30-day customer session management.
- **Unified `/account` Wallet Card (`components/account/member-wallet-card.tsx`, `member-portal.tsx`, `server/account/lookup.ts`):** Live SAR balance, closed-loop badge, quick top-up presets, and append-only ledger history inside `/account`.

---

## [2.6.0] — 2026-12-02 (Wave 3: Unified AZM Domain State, /online Tests, Log PII Scrubbing, Moyasar Host Allowlist & Outbox Dispatcher)

### Added

- **Engineering ADR-006 ([docs/engineering/WAVE_3_ONLINE_SECURITY_OUTBOX_ADR.md](docs/engineering/WAVE_3_ONLINE_SECURITY_OUTBOX_ADR.md)):** Full decision ledger for Wave 3.
- **Canonical AZM Enrollment Rule (`packages/domain/src/online/enrollment-state.ts`, `enrollment-state.test.ts`):** Unified `isDigitalEnrollmentActive()` and `DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES` in `@masar/domain`, consumed by `auth.ts` and `store.tsx`.
- **`/online` Regression Tests (`apps/web/src/server/online/vault.test.ts`, `config.test.ts`):** Covered AES-256-GCM AAD sealing/tamper rejection, legacy plaintext compatibility, and `ONLINE_SALES_ENABLED=yes` preview lockout.
- **Digital Delivery Script (`packages/db/package.json`):** Added `digital:dispatch` script and upgraded `prisma/dispatch-digital-delivery.ts` with `pending → sending → received | review` state transitions and `Idempotency-Key` dispatch.

### Security

- **Non-Prisma Log PII/Secret Redaction (`apps/web/src/server/log-entry.ts`):** Scrubs Saudi mobile numbers, `sk_test_`/`sk_live_` keys, and 40+ char bearer tokens from non-Prisma `error.message` and `error.stack`.
- **Moyasar Redirect Host Allowlist (`packages/payments/src/moyasar/adapter.ts`):** Enforced `https:` + `*.moyasar.com` (or `MOYASAR_HOSTED_PAGE_ORIGIN`) on hosted invoice URLs.
- **Vault Decryption Alerting (`apps/web/src/server/online/vault.ts`):** Emits sanitized `online.vault_decrypt_failed` warning to `stderr` without plaintext/ciphertext on `enc:v1:` decryption failure.

---

## [2.5.0] — 2026-12-02 (Wave 2: Payment Lease Integrity, Migration #37 Indexes, Webhook Rate Limit & Systemd Timers)

### Added

- **Engineering ADR-005 ([docs/engineering/WAVE_2_CONCURRENCY_DB_OPS_ADR.md](docs/engineering/WAVE_2_CONCURRENCY_DB_OPS_ADR.md)):** Full decision ledger for Wave 2 concurrency, database, webhook, and ops hardening.
- **Database Migration `#37` (`20261216090000_wave2_db_indexes`):** Added `order_items_product_version_idx`, `payment_attempts_reconcile_settled_idx`, and partial unique `payment_incidents_null_attempt_unique_idx` (`WHERE attempt_id IS NULL`), and synced all 7 Sprint 0 non-partial indexes into `schema.prisma`.
- **Scheduled Payment & Expiry Workers (`deploy/payments/systemd/`):** Added `masar-payments-reconcile.{service,timer}` (every 2m) and `masar-orders-expire.{service,timer}` (every 5m).
- **Regression Tests & CI Gate:** Added `apps/web/src/server/account/actions.test.ts` (SEC-01 `/account` fail-closed tests) and `migrate:status` check in `.github/workflows/ci.yml`.

### Security & Reliability

- **Payment Settlement Lease & `23505` Race Guard (`packages/db/src/payments/snapshot-plan.ts`, `apply-snapshot.ts`):** Kept `sync_lease_until` held across `markOrderPaid` until `recordSettlement` completes atomically, and mapped `23505` on `payment_attempts_provider_provider_payment_id_key` to `payment.already_used`.
- **Webhook Rate Limiting (`apps/web/src/server/payments/throttle.ts`, `webhook.ts`):** Added per-IP `allowWebhookFromIp()` (`429 Too Many Requests`) protecting `POST /api/payments/webhooks/[provider]` from burst abuse.

---

## [2.4.0] — 2026-12-02 (Wave 1: PCI v4.0.1 Tracking Isolation, Payment State Machine & AZM Coupon Fix)

### Added

- **Engineering ADR-004 ([docs/engineering/WAVE_1_PAYMENT_SECURITY_ADR.md](docs/engineering/WAVE_1_PAYMENT_SECURITY_ADR.md)):** Full decision ledger for Wave 1 of the 5-specialist site-engineering audit.
- **Site-Engineering Governance Pack (`.agents/` + `docs/engineering/SITE_ENGINEERING_AGENTS_GUIDE.md`):** Added 6 separation-of-duties agents, 6 domain skills, and `always_on` financial engineering rules.

### Security & Payments

- **PCI v4.0.1 & Bearer-Token Isolation (`proxy.ts`, `proxy-tracking.test.ts`):** Disabled third-party tracking scripts and enforced `Cache-Control: private, no-store` + `X-Robots-Tag: noindex` on `/checkout/orders/*`, `/checkout/demo-pay/*`, `/account`, and private `/online/*` member/activation routes (preserving tracking on public `/online` & `/online/program/*`).
- **Payment State Machine Fixes (`packages/domain/src/payments/verify.ts`, `verify.test.ts`):** Closed the `authorized` attempt dead-end (now exits cleanly via `void` when reversed or session closes without capture) and stopped misclassifying unsettled `captured` + `refunded` payments as `void`.
- **`/online/status` Rate Limiting (`features/online/store.tsx`):** Guarded outbound `verifyOrderPayment()` calls with `allowPaymentCheck(await requestIp())`.
- **Club Checkout Guard (`server/checkout/place-order.ts`):** Passed `membershipOnly: true` to `createOrder()`.

### Fixed

- **AZM `/online` Coupons & 1 SAR Minimum (`server/online/purchase-actions.ts`):** Re-quoted discounted totals via `quoteCart()` when a valid coupon is submitted (fixing `cart.price_changed` failures) and enforced the `100` halala Moyasar invoice minimum.

---

## [2.3.3] — 2026-12-01 (Hero Biomechanical Silhouette Laser Contour Trace)

### Added

- **Pixel-Locked Hero Laser Contour (`components/home/hero/hero-laser-contour.tsx`, `hero.tsx`, `hero.module.css`):** Added a zero-JS, GPU-composited (`60/120fps`) slow-gliding champagne-gold laser trace along the athlete's real front profile contour (`1376×768` matched via `preserveAspectRatio="xMinYMid slice"`) paired with a calm ice-cyan counter-trace along the outer shoulder & arm, honoring `prefers-reduced-motion: reduce`.

---

## [2.3.2] — 2026-12-01 (AZM 3D LiDAR Holographic Bio-Scan Upgrade)

### Changed

- **Upgraded `AzmLiveLab` Anatomical Scanner (`public/online/azm-lab-scan.jpg`, `azm-live-lab.tsx`, `azm-live-lab-data.ts`, `azm-live-lab.module.css`):** Replaced the geometric SVG figure with a studio-grade **3D LiDAR holographic athletic body scan**, volumetric `mix-blend-mode: screen` muscle activation hotspots (Gold primary / Ice-Cyan secondary), live targeting reticles, animated vertical LiDAR laser scan sweep, and interactive anatomical zone telemetry chips.

---

## [2.3.1] — 2026-12-01 (Production Build Fix, Mobile Zero-Overflow Header & High-Contrast Burger Menu)

### Fixed

- **Next.js 16 Turbopack Production Build (`server/account/demo.ts`, `actions.ts`, `account/page.tsx`):** Extracted `DEMO_MEMBER_PHONE` out of `"use server"` file `actions.ts` into `demo.ts` (Next.js Turbopack strictly forbids non-async exports in `"use server"` modules, which had blocked VPS Docker builds since `v2.1.0`). Verified full `next build` exits cleanly (`29/29` static pages + `0` errors).
- **Mobile Horizontal Overflow (`globals.css`, `site-header.module.css`):** Eliminated the `99px` horizontal overflow on `375px–390px` viewports by sizing the mobile header lockup logo (`--logo-height: 2rem`, `max-width: 9.25rem`), tightening mobile header gaps, and enforcing `overflow-x: clip` on `html` as well as `body`.
- **High-Contrast Mobile Burger Menu (`site-header.module.css`):** Styled `.menu summary` as a crisp bordered obsidian-glass button (`border: 1px solid var(--line-hover); background: var(--card)`) and upgraded `.menuPanel` to a viewport-clamped (`min(18.5rem, calc(100vw - 2rem))`), high-contrast layered drawer (`z-index: 50`) with bordered link cards and a full-width golden-rimmed **`عَزْم`** portal row.

---

## [2.3.0] — 2026-12-01 (AZM Unicorn Sports-Tech Portal, Kinetic Emblem & Interactive Lab)

### Added

- **Engineering ADR-003 ([docs/engineering/SPRINT_2_AZM_PORTAL_ADR.md](docs/engineering/SPRINT_2_AZM_PORTAL_ADR.md)):** Full architecture & UX decision ledger for the AZM Portal World.
- **Bespoke AZM Kinetic Emblem (`components/ui/azm-portal-glyph.tsx`):** Zero-dependency vector double-chevron AZM mark with full Dark/Light mode support.
- **Sculpted Header Portal Pill (`components/site-header.tsx`, `site-header.module.css`):** Kinetic obsidian-gold portal pill labeled cleanly **`عَزْم`** / **`AZM`** with GPU specular sheen sweep and live cyan pulse dot.
- **Mobile Bottom TabBar Centerpiece Orb (`components/tab-bar.tsx`, `tab-bar.module.css`):** Elevated glowing AZM Orb in the center of the mobile tab bar linking directly to `/online`, with Day-Mode safe `var(--accent-fg)` active contrast.
- **Interactive Touch-Before-You-Buy `AzmLiveLab` (`features/online/azm-live-lab.tsx`, `azm-live-lab.module.css`, `landing.tsx`):**
  - Clear 3-step `GuidedJourneyStrip` explaining the AZM experience in 3 seconds.
  - 4 interactive sports-science goals (`حرق الدهون`, `بناء العضل`, `القوة والأداء`, `الاستشفاء والمرونة`) driving a live illuminated anatomical SVG heatmap, telemetry readouts, 42-day progression SVG curve, and a 1-tap Web Audio `3-1-1` live tempo pacer.

### Changed

- **Carbon-Obsidian Performance Lab Atmosphere (`app/[locale]/online/[[...screen]]/online.css`):** Added subtle telemetry grid and gold/cyan ambient horizon to `.mo` on `/online` while keeping Light Mode (`data-theme="light"`) crisp and daylight-safe.

---

## [2.2.0] — 2026-12-01 (Sprint 1 Revenue Multipliers, QR Gate Pass, PDPL Vault & GEO 2.0)

### Added

- **Engineering ADR-002 ([docs/engineering/SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md](docs/engineering/SPRINT_1_REVENUE_AND_RESILIENCE_ADR.md)):** Full decision & invariant ledger for Sprint 1.
- **Digital Club Gate QR Pass (`components/account/member-qr-pass.tsx`):** Pure React SVG QR entry pass powered by `uqr` (`encode`) with zero `dangerouslySetInnerHTML` and strict CSP compliance.
- **Club × AZM Cross-Sell & BNPL Anchoring:** Added bilingual 4-installment BNPL hints on `PlanGrid` cards, `AzmCrossSellCard` inside `CartContents`, and optional coupon code support (`parseCouponCode`) on `/online` checkout.
- **AZM Native Mobile Bottom Tab Bar (`features/online/frame.tsx` & `online.css`):** Fixed 5-tab mobile bottom navigation (`اليوم · التمرين · خطتي · تقدّمي · حسابي`) with `safe-area-inset-bottom` ergonomics.
- **PWA Web App Manifest (`apps/web/src/app/manifest.ts`):** Standalone Arabic RTL home-screen installability for iOS & Android.
- **GEO 2.0 Signals:** Added `/online` to `/llms.txt` and dynamic confirmed `amenityFeature` (`LocationFeatureSpecification`) to `ExerciseGym` JSON-LD.

### Security & Reliability

- **Encrypted Support Cases at Rest (`vault.ts`):** Version-prefixed `AES-256-GCM` (`enc:v1:`) encryption for `DigitalSupportCase.question` and `answer` (backward compatible with legacy rows) + buffer length guard in `reveal()` + max 5 open cases cap.
- **Atomic Hydration SQL Upsert (`engagement-actions.ts`):** Eliminated concurrent read-modify-write race conditions on water/protein tracking via single PostgreSQL `ON CONFLICT DO UPDATE`.
- **Complete PDPL Erasure (`portal-actions.ts`):** Extended `eraseProfile()` to also delete `digital_activity` records.

### Changed & Optimized

- **Gym-Floor Workout Player (`workout-tools.tsx`, `pose-coach.tsx`):** Added Web Audio 880Hz chime + haptic vibration + clean auto-stop on `RestTimer`, auto-incrementing `SetInputs` (`key={nextSet}`), and Screen Wake Lock API during pacing/camera sessions.
- **Performance & RSC:** Parallelized `HomePage` DB reads (`Promise.all`), wrapped `onlineOffers()` in React `cache()`, switched `listAdminSupportCases` to minimal `select`, and enabled Next.js AVIF/WebP optimization on all AZM hero/twin images.

---

## [2.1.0] — 2026-12-01 (Sprint 0 Unicorn Hardening, UX Polish & Full Architecture ADR)

### Added

- **Engineering Architecture Decision Record ([docs/engineering/SPRINT_0_HARDENING_ADR.md](docs/engineering/SPRINT_0_HARDENING_ADR.md)):** Full line-by-line technical reference covering every security, database, CAPI, UX, and DevOps invariant for onboarding and audit teams.
- **Database Migration `#36` (`20261215090000_sprint0_db_hardening`):**
  - Updated `protect_digital_offer()` trigger so commercial contract fields (`version_id`, `access_days`, `terms_version`, `approved_at`) remain strictly immutable while active club staff can safely update editorial `content` JSONB from `/admin/online/programs`.
  - Added 9 composite & partial PostgreSQL indexes (`digital_delivery_pending_idx`, `digital_support_cases_status_created_idx`, `digital_enrollments_version_idx`, `digital_enrollments_terms_accepted_idx`, `digital_enrollments_expires_idx`, `orders_club_status_created_idx`, `audit_logs_club_action_created_idx`, `staff_sessions_expires_idx`, `payment_incidents_open_idx`).
- **Signature Kinetic Duotone Icons & Symmetric Bento Grids:**
  - Bespoke 60fps GPU-only kinetic duotone icons for the 5-pillar Trust Bar (`highlight-icons.tsx`) and symmetric `3×2` In-Club Facilities grid (`facility-icons.tsx`, `facility-list.tsx`).
- **Unified Official Vector SVG Payment Badges (`payment-logos.tsx`, `payment-logos.module.css`):**
  - Standardized Footer, Checkout, and Cart onto official vector SVGs (`mada.svg`, official Visa path, 3-path Mastercard, zero-double-box Apple Pay paths, `tabby.svg`, `tamara.svg`, and dark-glass Bank Transfer badge).
- **Root `.gitattributes`:** Enforced LF line endings for `*.sh`, `Dockerfile`, and `*.sql` across Windows/Linux workflows.
- **AZM Editorial Hero (`public/online/azm-hero-pro.jpg`):** Upgraded `/online` landing hero visual with frosted glass caption and smooth responsive framing.

### Security & Compliance

- **Locked down `/account` PII exposure (`SEC-01`):** Gated `/account` (`404` when `SITE_INDEXABLE=true`) and restricted preview `lookupMemberAction` strictly to `DEMO_MEMBER_PHONE` until SMS/WhatsApp OTP ships.
- **Hardened AZM Auth & Preview Guards (`SEC-02`):** Blocked `onlinePreview()` when `ONLINE_SALES_ENABLED=yes`; enforced `onlineEnabled()` in `requireEnrollment()`; wrapped `currentEnrollment()` in React `cache()`; upgraded HTTPS AZM cookies to `__Host-`; revoked prior unused claim tokens on `issueClaim()`.
- **Fixed Admin RBAC & Audit Normalization (`SEC-03`):** Upgraded `replySupportCaseAction` from `customers.read` to `catalog.write`, capped `contentJson` at `100,000` bytes, and normalized `audit_logs.actor` to `staffActor(staff.id)`.
- **Transparent Telemetry & 18+ Alignment (`PDPL-01`):** Replaced static fabricated HR (`112+ bpm`) and hardcoded `HRV: متوازن` in `DigitalTwinHud` with real logged workload & dynamic recovery status; raised `MASAR FIT AI` `MIN_AGE` to `18`; removed internal `(AZM-09)` code from customer copy; made `PaymentMethodPicker` fully bilingual (`ar`/`en`) with SAMA-compliant BNPL disclosures.

### Fixed

- **CI AST Guard (`QA-01`):** Removed `"use client"` dictionary import from `FoodPicker`, passing `FoodPickerCopy` from Server Component `survey-fields.tsx` (`content-consumers.test.ts` restored to `830/830`).
- **AZM PoseCoach Camera (`WEB-01`):** Allowed `Permissions-Policy: camera=(self)` strictly on `/online/:path*` and bound `videoRef.current.srcObject` in `useEffect([cameraOn])`.
- **AZM Server-Side CAPI Blindspot (`CAPI-01`):** Wired `stampOrderTracking()` into `buyOnline()` and enforced global payment-start throttling in `startOnlinePayment()`.
- **SEO & Broken Links (`SEO-01`):** Enabled dynamic `generateMetadata` on `/online` (indexable public storefront when `SITE_INDEXABLE=true`), pointed header AZM link to canonical `/online` (fixing `/en/online` 404), and fixed `/contact` fallback to `/#contact`.
- **Mobile Hero, Arabic Typography & Light Mode (`UX-01`):** Fixed mobile Hero athlete portrait cropping (`60svh`, `object-position: 26% 14%`), eliminated Arabic Hamza/descender line collisions site-wide (`line-height: 1.36–1.42`, `row-gap: 0.22em`), added `viewportFit: "cover"` + `overflow-x: clip`, fixed `CtaBand` & `ChatButton` Light Mode contrast, and restored mobile WhatsApp floating access.
- **DevOps Production Readiness (`DEVOPS-01`):** Forwarded all `ONLINE_*` & `DB_POOL_MAX` env vars in `deploy/compose.yml`, added `caddy` `service_healthy` dependency + HTTP/3 + log rotation, tuned `packages/db/src/client.ts` `pg.Pool` timeouts, and upgraded `deploy/update.sh` with `masar-app:previous` image preservation, pre-migration backup hook, and 60s healthcheck verification.

---

## [2.0.0] — 2026-12-01

### Added

- **AZM Digital Portal (`/online`) — Full Integration & Evolution:**
  - **Digital Twin Engine & Cinematic HUD (`@masar/domain` + `/online/today`):** Acute load, 7-day load, training impact, recovery score, muscle readiness segments, encrypted morning readiness check-in (`AES-256-GCM`), and reactive recovery/rank aura.
  - **Next-Action Single-Mission Hero (`NextActionHero`):** Clear above-the-fold mission card directing subscribers to their immediate next step (`Survey` -> `Today's Workout` -> `Meals & Hydration` -> `Weekly Progress`).
  - **Cinematic Workout Arena (`/online/workout`):** Dynamic per-session biomechanics (primary/secondary muscles, prescription, form cues, 3 interactive phases, rest timer, live set logger, and optional on-device 3-1-1 `PoseCoach` + local alignment camera).
  - **Gamification, Hydration & Coach Cases:** XP, ranks (`starter` -> `fighter` -> `champion` -> `elite`), daily streaks, 6 badges, daily water & protein trackers, auto-generated weekly shopping list, interactive SVG weight trend chart, and subscriber-to-coach support cases.
  - **Outbox Worker (`packages/db/prisma/dispatch-digital-delivery.ts`):** Safe concurrent processor using `FOR UPDATE SKIP LOCKED`.
- **Full Dynamic Admin Control Panel for AZM (`/admin/online`):**
  - `/admin/online` — Live AZM KPIs (published offers, active enrollments, open coach cases, logged sets).
  - `/admin/online/programs` — Dynamic JSON/goals editor for `DigitalOffer.content` (sessions, meals, biomechanics, `imageUrl`, hydration & protein goals) validated with Zod 4 + `AuditLog`.
  - `/admin/online/cases` — Coach Support Inbox with club-scoped anti-IDOR protection, instant replies, and `AuditLog`.
  - `/admin/online/enrollments` — Subscriber progress, survey status, logged sets, and expiry tracking.
  - Sidebar navigation group `عَزْم الرقمي` with full RBAC (`requireStaff`) and AST guard coverage (`115/115`).
- **Database Migrations (`35` total):**
  - `20261211090000_digital_programs`
  - `20261212090000_digital_readiness_and_sets`
  - `20261213090000_digital_hydration_and_cases`
- **Masar Al-Abtal Brand & Theme Overhaul:**
  - Obsidian & Championship Gold design system with full **Night & Day Mode** (`[data-theme="light"]`, WCAG AA+ contrast across both Masar & AZM).
  - `MASAR FIT AI` instant fitness assessment calculator + `/account` member portal.
  - Parent-brand unification: AZM explicitly endorsed as `أحد برامج مسار الأبطال` with persistent `موقع مسار الأبطال` return button and parent footer.

### Changed

- Redesigned `/online/survey/*` into a centered, mobile-first Obsidian-Gold wizard with 56px+ thumb-zone choice cards and horizontal scroll-snap steppers on mobile.
- Extended `programSchema` (`apps/web/src/features/online/model.ts`) with optional `biomechanics`, `imageUrl`, and `goals` fields (100% backward compatible).

### Fixed

- Fixed RTL label reversal on Digital Twin stage (`dir="ltr"` overlay so labels align over the correct figures).
- Fixed Day Mode contrast bugs (dark card backgrounds with flipped dark text, bright yellow text on white surfaces).
- Fixed relative CSS module import paths in `/admin/online/{programs,cases,enrollments}/page.tsx`.
- Removed orphaned `coach-journey-bar` component files.

---

## [1.0.0] — Initial Baseline

- Core Masar Al-Abtal club web platform, dynamic `/admin` CMS & Sales catalog, Moyasar payments integration, 2FA/TOTP staff security, and PostgreSQL 16 + Prisma 7 foundation.
