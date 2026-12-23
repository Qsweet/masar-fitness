# Integrations Map — Phase Zero Discovery

- **Baseline:** branch `claude/engineering-audit-v1`, commit `6c75049` (2026-12-23).
- **Method:** static inspection of code and configuration. No provider, production or sandbox endpoint was called. Secrets are referenced by environment-variable **name** only.
- **Path shorthand:** `web/` = `apps/web/src/`. `EA-NNN` = `docs/audit/ENGINEERING_AUDIT.md`.
- **Status vocabulary:** "in code" means implemented at this commit; it does not mean enabled or verified in production. No sandbox run against Moyasar, Tabby or Tamara is recorded in the repository (`docs/audit/TEST_REPORT.md`).

## 1. Summary

| #   | Integration                                                            | Direction             | Status in code                                          | Section |
| --- | ---------------------------------------------------------------------- | --------------------- | ------------------------------------------------------- | ------- |
| 1   | Moyasar (cards, mada, Apple Pay via hosted page)                       | out + webhook in      | Implemented behind the provider port                    | §2.1    |
| 2   | Fake payment provider                                                  | in-process            | Implemented, loopback only                              | §2.2    |
| 3   | Tabby                                                                  | out + webhook in      | Implemented outside the port                            | §2.3    |
| 4   | Tamara                                                                 | out + webhook in      | Implemented outside the port                            | §2.4    |
| 5   | Wallet (internal ledger)                                               | internal              | Implemented; top-up uses Moyasar                        | §2.5    |
| 6   | Customer messaging webhook (OTP, receipt, recovery)                    | out                   | Implemented, provider-agnostic                          | §3.1    |
| 7   | Sign-in e-mail (HTTP mail API)                                         | out                   | Implemented                                             | §3.2    |
| 8   | Digital delivery connectors (`activation`, `nadaro`, `daftra`)         | out                   | Worker implemented; two connectors not wired in Compose | §3.3    |
| 9   | Server-side conversions: GA4, Meta, Snapchat, TikTok, OpenAI           | out                   | Implemented (`packages/tracking`)                       | §4.1    |
| 10  | Browser tags: GTM, GA4, Google Ads, Meta, Snapchat, TikTok, X, OpenAI  | browser → third party | Implemented, consent-gated                              | §4.2    |
| 11  | CRM                                                                    | —                     | **NOT PRESENT**                                         | §5      |
| 12  | IndexNow, sitemaps, site verification                                  | out / served          | Implemented, gated by `SITE_INDEXABLE`                  | §6      |
| 13  | MediaPipe WASM and models from public CDNs                             | browser → third party | Implemented                                             | §7      |
| 14  | restic backup repository                                               | out                   | Implemented                                             | §8      |
| 15  | Docker / Caddy / GitHub (deploy path)                                  | infra                 | Implemented                                             | §8      |
| 16  | LLM content pipeline (Anthropic)                                       | —                     | Key-presence check only; **no API call in code**        | §9      |
| 17  | Static outbound links (WhatsApp `wa.me`, Google Maps, social profiles) | browser navigation    | Links only, no API                                      | §9      |

## 2. Payments

### 2.1 Moyasar

| Aspect                               | Detail                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose                              | Card payment for club orders, Yalla Start orders and wallet top-ups.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Model                                | **Hosted invoice** (`POST /invoices`, redirect to Moyasar's page). No card fields, no SDK, no embedded form (`packages/payments/src/moyasar/adapter.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                     |
| mada / Visa / Mastercard / Apple Pay | Not separate integrations. The method is chosen on Moyasar's hosted page. The site's "mada / Apple Pay" picker is client-side state only (`web/components/checkout/payment-method-picker.tsx:123`); `payOrder` branches only for `tabby` / `tamara` (`web/server/payments/actions.ts`). No Apple Pay merchant-domain association file exists in the repo (`git ls-files \| grep -i well-known` is empty), consistent with the hosted model. The parser recognises `source.type` values `creditcard`, `applepay`, `samsungpay`, `stcpay`, `sadadbill` (`moyasar/parse.ts:56`). |
| Outbound auth                        | HTTP Basic with `MOYASAR_SECRET_KEY` (`moyasar/http.ts`); `sk_test_` / `sk_live_` prefix must match `PAYMENTS_MODE` (`packages/payments/src/config.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Inbound auth                         | `secret_token` in the webhook body compared in constant time with `MOYASAR_WEBHOOK_SECRET` (min. 32 chars); `live` flag must match mode (`moyasar/webhook.ts`). Moyasar does not sign the body, so the body is treated as an alert only.                                                                                                                                                                                                                                                                                                                                      |
| Endpoint                             | `POST /api/payments/webhooks/moyasar` → `web/server/payments/webhook.ts`: provider match (404), per-IP rate limit (429), size limit (413), auth (401), immediate 200, processing in `after()`.                                                                                                                                                                                                                                                                                                                                                                                |
| Timeout / retry                      | 10 s per call (`PROVIDER_TIMEOUT_MS`, `packages/payments/src/timing.ts`). **No automatic retry** on invoice creation (no documented idempotency key; a retry could create two payable invoices). Network errors, timeouts and 5xx map to `unreachable`.                                                                                                                                                                                                                                                                                                                       |
| If it fails                          | Start failure: order stays `pending_payment`, customer returns to the order page with a notice. Unknown outcome: reconciliation (`payments:reconcile`, 2-minute timer, exponential back-off 2→30 min) re-reads the provider; orphan sessions searched for 1 h; `stuck_pending` incident after 1 h; settled attempts re-checked daily for 7 days.                                                                                                                                                                                                                              |
| Idempotency                          | `payment_attempt` row created before redirect; settlement in `markOrderPaid` under an order lock with unique provider-payment constraints; activation once per order; a webhook, a browser return and reconciliation can all race safely (`packages/payments/src/sync.ts`, `packages/db/src/commerce/mark-order-paid.ts`).                                                                                                                                                                                                                                                    |
| Data shared                          | Attempt id, order reference, amount, currency, description containing only the reference, return URLs. **No name, phone or e-mail** (`HostedPaymentRequest` in `port.ts`). Card data is entered at Moyasar only.                                                                                                                                                                                                                                                                                                                                                              |
| Stored from provider                 | Machine codes and ids only; the error `message` and cardholder fields are never read or logged (`moyasar/http.ts`, `moyasar/webhook.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Tests                                | `packages/payments/src/moyasar/adapter-create.test.ts`, `adapter-read.test.ts`, `webhook-map.test.ts`; `packages/payments/src/flow.integration.test.ts`, `notify.integration.test.ts`, `reconcile.integration.test.ts`; `packages/db/src/payments-*.integration.test.ts` (6 files); `web/server/payments/webhook.test.ts`; `web/server/env/parse-env-payments.test.ts`. All use stubbed `fetch`; no sandbox evidence.                                                                                                                                                         |

### 2.2 Fake provider

In-memory implementation of the same port (`packages/payments/src/fake/fake-provider.ts`) with a demo payment page (`/checkout/demo-pay/[session]`). Allowed only with a loopback `SITE_URL` and `PAYMENTS_ALLOW_FAKE` on production builds; webhook secret `PAYMENTS_FAKE_WEBHOOK_SECRET`. Used by `apps/web/e2e/payments*.spec.ts` and integration tests. No external traffic.

### 2.3 Tabby

| Aspect          | Detail                                                                                                                                                                                                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose         | Four-instalment checkout for the same orders.                                                                                                                                                                                                                                                                        |
| Outbound        | `POST {TABBY_API_BASE}/api/v2/checkout` (allow-list of two bases; anything else disables Tabby), Bearer `TABBY_SECRET_KEY`, `TABBY_MERCHANT_CODE` (`packages/payments/src/bnpl/clients.ts`, `config.ts`).                                                                                                            |
| Inbound         | `POST /api/payments/webhooks/tabby`. **No signature or shared-secret check on the request**; the body supplies only a payment id, and the decision comes from re-reading the payment at Tabby with the secret key, then capture (`web/server/payments/bnpl-runtime.ts:158`). Per-IP rate limit and size limit apply. |
| Timeout / retry | 8 s, no client retry. Webhook replies 503 for transient faults and 404 for an unknown order so Tabby retries; 200 after settlement or after opening an incident.                                                                                                                                                     |
| If it fails     | Session creation failure → customer returned with a "failed" notice; order remains payable. Verified money that cannot be applied (amount/currency mismatch, order expired or already paid) opens a `payment_incident`; no automatic refund.                                                                         |
| Idempotency     | `markOrderPaid` once per order; a repeat with the same provider payment id is a no-op. **No `payment_attempt`, not covered by reconciliation** (EA-003, EA-095).                                                                                                                                                     |
| Data shared     | Buyer **name, mobile (E.164), optional e-mail**, order reference, amount, item title, return URLs.                                                                                                                                                                                                                   |
| Tests           | `packages/payments/src/bnpl/*.test.ts` (7 files), `web/server/payments/bnpl-runtime.test.ts`, `bnpl-runtime-retry.test.ts`. Stubbed only.                                                                                                                                                                            |

### 2.4 Tamara

| Aspect          | Detail                                                                                                                                                                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Outbound        | Checkout API at the production or sandbox host selected by `TAMARA_SANDBOX`; Bearer `TAMARA_API_TOKEN`.                                                                                                                                                     |
| Inbound         | `POST /api/payments/webhooks/tamara`; JWT taken from the `tamaraToken` query parameter or `Authorization` header and verified with `TAMARA_NOTIFICATION_TOKEN` (`bnpl/tamara-verify.ts`). Only `order_approved` is acted on, followed by an authorise call. |
| Failure / retry | 503 for transient faults and unknown orders; 401 on bad token; incidents for permanent rejections.                                                                                                                                                          |
| Idempotency     | Same as Tabby. **Capture step is not implemented** (EA-002).                                                                                                                                                                                                |
| Data shared     | Buyer name, mobile, optional e-mail, order reference, amount, description, country code.                                                                                                                                                                    |
| Tests           | `bnpl/tamara-jwt.test.ts`, `tamara-verify.test.ts`, `web/server/payments/bnpl-runtime-tamara.test.ts`, `bnpl-runtime-tamara-retry.test.ts`. Stubbed only.                                                                                                   |

### 2.5 Wallet

Internal ledger (`packages/db/src/wallet`, `web/server/wallet`). Paying an order debits the ledger and settles in one transaction; top-ups are Moyasar invoices settled by `web/server/payments/wallet-topup-settlement.ts` (status lock + ledger `idempotencyKey`), triggered from the webhook's `unknown_reference` branch and on return to `/account`. Top-ups are outside periodic reconciliation (EA-015). Tests: `web/server/wallet/pay-order.integration.test.ts`, `wallet-topup-settlement.test.ts`.

## 3. Messaging, e-mail and delivery connectors

### 3.1 Customer messaging webhook

| Aspect      | Detail                                                                                                                                                                                                                              |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose     | OTP codes, payment receipts, abandoned-order recovery. Provider-agnostic JSON POST to an operator-supplied gateway (`web/server/messaging/transport.ts`). No specific vendor is integrated in code.                                 |
| Auth        | Optional Bearer `MESSAGING_WEBHOOK_TOKEN`; URL from `MESSAGING_WEBHOOK_URL`.                                                                                                                                                        |
| Timeout     | 5 s, no retry, no queue.                                                                                                                                                                                                            |
| If it fails | Unconfigured → `delivered: false` (fail-closed), except in a proven preview (`web/server/preview-mode.ts`). A failed receipt does not affect the order: activation already happened. A failed OTP means the customer cannot log in. |
| Idempotency | Receipt: check-then-send-then-record in `audit_logs`; **not atomic**, two concurrent calls can send twice (stated in `web/server/messaging/order-receipt.ts:31-33`). OTP and recovery: none at transport level.                     |
| Data shared | **Mobile number (E.164) and message text**, which contains the OTP code or the order reference, amount and a link carrying the order's public token.                                                                                |
| Tests       | `web/server/messaging/transport.test.ts`, `order-receipt.test.ts`, `order-receipt.integration.test.ts`.                                                                                                                             |

### 3.2 Sign-in e-mail (Yalla Start)

| Aspect      | Detail                                                                                                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose     | One-time sign-in link for members (`web/server/online/auth-actions.ts`).                                                                                                                                                     |
| Transport   | HTTPS POST to `ONLINE_MAIL_URL` with Bearer `ONLINE_MAIL_TOKEN`; sender from `ONLINE_MAIL_FROM`. The body switches to a provider-specific shape when the URL host is a known mail API, otherwise a generic template payload. |
| Timeout     | Bounded by `AbortSignal.timeout`; `redirect: "error"`; errors swallowed so the response never reveals whether the address exists.                                                                                            |
| If it fails | The customer sees the same "sent" notice and receives nothing; no retry, no log line. Sales are closed entirely when mail is not configured (`onlineSalesOpen`, `web/server/online/config.ts`).                              |
| Data shared | **E-mail address** and a one-time token in the URL fragment.                                                                                                                                                                 |
| Tests       | No dedicated test of `sendSignIn` was found (`git grep -l sendSignIn` returns only the action and its caller).                                                                                                               |

### 3.3 Digital delivery connectors

`packages/db/prisma/dispatch-digital-delivery.ts` drains `digital_delivery` rows (`FOR UPDATE SKIP LOCKED`) for targets `activation`, `nadaro`, `daftra`, POSTing `{orderId, target}` with Bearer token and an `Idempotency-Key` header; 10 s timeout; failure moves the row to `review` (no automatic retry).

- `activation` uses `ONLINE_MAIL_URL` / `ONLINE_MAIL_TOKEN`.
- `nadaro` and `daftra` read `NADARO_WEBHOOK_URL` / `NADARO_WEBHOOK_TOKEN` and `DAFTRA_WEBHOOK_URL` / `DAFTRA_WEBHOOK_TOKEN`. **These four variables are not passed by `deploy/compose.yml` and are absent from `deploy/.env.example`**, and no systemd unit runs the worker (EA-017). Rows for these targets therefore stay `pending`.
- What `nadaro` and `daftra` are (training-content platform, invoicing system) is not documented in code beyond their names.
- Data shared: order id only.

## 4. Analytics and marketing

Configuration lives in the database per club (`TrackingIntegration`, managed at `/admin/integrations`), with secrets encrypted using a key derived from `ADMIN_SECRET_KEY` (`packages/tracking/src/secret.ts`). Public ids can also come from environment variables `TRACKING_GTM_ID`, `TRACKING_GA4_ID`, `TRACKING_META_PIXEL_ID`, `TRACKING_SNAP_PIXEL_ID`, `TRACKING_TIKTOK_PIXEL_ID`, `TRACKING_GOOGLE_ADS_ID`, `TRACKING_GOOGLE_ADS_LABEL` (`web/server/tracking/site-config.ts`). Provider list: `packages/domain/src/tracking/providers.ts`.

### 4.1 Server-side conversions (`packages/tracking`)

| Platform                   | Endpoint host              | Payload builder      | Max event age |
| -------------------------- | -------------------------- | -------------------- | ------------- |
| GA4 (Measurement Protocol) | `www.google-analytics.com` | `payloads/ga4.ts`    | 72 h          |
| Meta Conversions API       | `graph.facebook.com`       | `payloads/meta.ts`   | 168 h         |
| Snapchat Conversions API   | `tr.snapchat.com`          | `payloads/snap.ts`   | 168 h         |
| TikTok Events API          | `business-api.tiktok.com`  | `payloads/tiktok.ts` | 168 h         |
| OpenAI ads Conversions API | `bzr.openai.com`           | `payloads/openai.ts` | 167 h         |

Google Ads and X have **no server-side path**; GTM is a browser container (Decisions 88-5, 90-1).

| Aspect          | Detail                                                                                                                                                                                                                                                                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trigger         | Only `purchase`. Rows are inserted into `tracking_outbox` **inside the settlement transaction** (`packages/db/src/commerce/mark-order-paid.ts:220` → `packages/db/src/tracking/enqueue.ts`).                                                                                                                                               |
| Worker          | `tracking:dispatch` every minute: claims a batch of 50 with a lease and claim token, builds the payload at send time, decrypts the secret only then (`packages/tracking/src/dispatch.ts`).                                                                                                                                                 |
| Timeout / retry | 10 s per request, `redirect: "error"`. Retry on network error, 408, 429, 5xx (and all TikTok body errors); back-off 1, 5, 30, 120, 720 min; dead after 6 attempts; payload or key errors die immediately (`packages/domain/src/tracking/delivery.ts`).                                                                                     |
| If it fails     | **No effect on the order.** Outcome is recorded per attempt and shown in the admin panel.                                                                                                                                                                                                                                                  |
| Consent         | Not sent unless the buyer's consent captured at purchase covers the platform category (`analytics` for GA4, `ads` for the rest).                                                                                                                                                                                                           |
| Retention       | Identifiers are purged after the retention window by `tracking:purge` (daily); purged orders cannot be sent.                                                                                                                                                                                                                               |
| Data shared     | Order reference, value, currency, items; **SHA-256 of the mobile number** (per-platform switch); click ids and platform cookies (`fbc`, `fbp`, etc.); for Meta also **client IP and user agent**. No name or e-mail.                                                                                                                       |
| Tests           | `packages/tracking/src/payloads.test.ts`, `openai-payload.test.ts`, `secret.test.ts`, `transport-choice.test.ts`, `dispatch.integration.test.ts`; `packages/db/src/tracking*.integration.test.ts` (4 files); `packages/domain/src/tracking/*.test.ts`. `TRACKING_TRANSPORT=fake` (no network) is accepted only with a loopback `SITE_URL`. |

### 4.2 Browser tags

Loaded by `web/components/tracking/tag-loader.tsx` through per-vendor modules in `web/components/tracking/vendors/` (`google.ts` for GTM/GA4/Google Ads, `meta.ts`, `snap.ts`, `tiktok.ts`, `x.ts`, `openai.ts`), only after consent (`consent-banner.tsx`, `consent-cookie.ts`). The CSP is widened per request only for enabled platforms (`web/config/tracking-csp.ts`, `web/proxy.ts`). Tags and attribution capture are disabled on admin, account, order and Yalla Start member paths (`web/proxy.ts:93-119`).

### 4.3 Purchase de-duplication

| Mechanism                             | Detail                                                                                                                                                                                             |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared event id                       | Browser and server use the same id `purchase.<order_id>` (`purchaseEventId` in `@masar/domain`; `web/server/tracking/purchase-event.ts`).                                                          |
| Per-platform field                    | Meta `eventID` / `event_id`; TikTok `event_id`; Snapchat `client_dedup_id` + `transaction_id`; OpenAI `event_id` / `id`; GA4 and Google Ads `transaction_id` = order reference; X `conversion_id`. |
| Browser event only for settled orders | `purchasePayload` returns `null` unless the stored status is `paid` or `fulfilled`.                                                                                                                |
| First-view rule for identifiers       | Hashed phone and X click id are written to the page only on the first render of the order page, enforced in the database (`claimBrowserPurchase`, table `tracking_browser_purchases`).             |
| Server-side single enqueue            | One outbox row per order and provider, created in the settlement transaction; claim token prevents double write by overlapping workers.                                                            |
| Tests                                 | `web/server/tracking/browser-share.test.ts`, `stamp-order.test.ts`, `web/components/tracking/vendors/vendors.test.ts`, `track.test.ts`, `apps/web/e2e/tracking-site.spec.ts`.                      |

Not verified here: whether GA4 de-duplicates a browser `purchase` and a Measurement Protocol `purchase` with the same `transaction_id` in the configured property (platform-side behaviour).

## 5. CRM

**NOT PRESENT.** `git grep -n -i '\bcrm\b' -- apps packages deploy` (documentation excluded) returns only comments: one stating that the customer system is elsewhere, and one in `packages/payments/src/notify.ts:14` noting that another system on the same merchant account (the CRM is given as the example) may produce payment events, so unknown references are ignored rather than treated as errors. No client, webhook, export job or shared table links the two systems.

## 6. Search and discovery

| Item              | Detail                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IndexNow          | `POST https://api.indexnow.org/indexnow` after publish (`web/server/indexnow/submit.ts`, `queue.ts`, `notify.ts`). Auth by key file `/<INDEXNOW_KEY>.txt` served from `proxy.ts`. No-op unless `SITE_INDEXABLE` is true and the key is set. Never throws; failure is logged and does not fail the publish. Data: own URLs only. Tests: three unit files in `web/server/indexnow/`, `apps/web/e2e/indexable.spec.ts`. |
| Sitemaps / robots | `/sitemap.xml`, `/sitemaps/[file]`, `robots.ts`, `/llms.txt`, RSS. Served, no outbound call.                                                                                                                                                                                                                                                                                                                         |
| Site verification | Meta tags from `GOOGLE_SITE_VERIFICATION`, `BING_SITE_VERIFICATION`, `YANDEX_SITE_VERIFICATION` (`web/server/verification.ts`).                                                                                                                                                                                                                                                                                      |
| Structured data   | JSON-LD generated server-side (`web/server/structured-data*.ts`); no external call.                                                                                                                                                                                                                                                                                                                                  |

## 7. Third-party assets loaded at runtime

| Asset                               | Host                                            | Where                                                 | Notes                                                                                                                                                                                              |
| ----------------------------------- | ----------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MediaPipe Tasks Vision WASM         | `cdn.jsdelivr.net` (version pinned in the URL)  | `web/features/online/form-scan-vision.ts:7`           | Fetched by the member's browser when a camera scan starts.                                                                                                                                         |
| Pose landmarker models (full, lite) | `storage.googleapis.com`                        | `web/features/online/form-scan-vision.ts:9-11`        | Same.                                                                                                                                                                                              |
| CSP allowance                       | —                                               | `web/config/csp.ts:14-15`, applied to scan paths only | No Subresource Integrity (WASM/`fetch` loads); availability and integrity of the scan feature depend on two external hosts. Camera frames are processed in the browser; no video upload was found. |
| Vendor tag scripts                  | Google, Meta, Snapchat, TikTok, X, OpenAI hosts | §4.2                                                  | Consent-gated.                                                                                                                                                                                     |
| Fonts                               | Self-hosted (`next/font/local`)                 | `web/app/fonts.ts`                                    | No font CDN.                                                                                                                                                                                       |

Failure behaviour: if either host is blocked or down, the scan cannot initialise; the rest of the member area is unaffected. No automated test covers the CDN load path.

## 8. Infrastructure integrations

| Integration          | Purpose / detail                                                                                                                                                                                        | Auth (names only)                                                                                          | Failure behaviour                                                                                   | Tests                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| restic backup        | `pg_dump` + media volume to an encrypted repository; image `restic/restic:0.20.0` pinned by digest; daily run, weekly check; status files surfaced in admin (`deploy/backup/*`, `web/server/backup/*`). | `RESTIC_REPOSITORY`, `RESTIC_PASSWORD`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION` | Status recorded per run; `deploy/update.sh` takes a pre-migration backup when restic is configured. | `packages/db/src/backup-scripts.integration.test.ts`, `backup-production.integration.test.ts`, `backup-env-file.test.ts`; CI installs restic with checksum. |
| Docker Compose       | Four services (`deploy/compose.yml`); app health check on `/api/health`.                                                                                                                                | `deploy/.env` on host                                                                                      | `restart: unless-stopped`.                                                                          | `packages/db/src/deploy-start.test.ts`; no image build in CI.                                                                                               |
| Caddy                | TLS termination and reverse proxy for `SITE_HOST` (`deploy/Caddyfile`).                                                                                                                                 | ACME (automatic)                                                                                           | —                                                                                                   | None.                                                                                                                                                       |
| GitHub (pull deploy) | `deploy/update.sh` fetches a tracked branch every 2 min, builds and restarts; `deploy/lab/promote.py` for image-only promotion.                                                                         | Host Git credentials (not in repo)                                                                         | Rollback policy per Decision 135; simulated only.                                                   | `deploy/lab/test_promote.py`; shellcheck in CI.                                                                                                             |
| Public IP lookup     | `deploy/bootstrap.sh:58` calls a public IP echo service once at bootstrap, with a local fallback.                                                                                                       | None                                                                                                       | Falls back to `hostname -I`.                                                                        | None.                                                                                                                                                       |

## 9. Present in name only

- **Anthropic API:** `web/server/content-pipeline/key.ts` checks only whether `ANTHROPIC_API_KEY` is set; the comment states that no API is called at this stage (Decision 125). The variable is not passed in `deploy/compose.yml`.
- **WhatsApp, Google Maps, social networks:** outbound links (`wa.me`, map short links, profile URLs) in content and components; no API integration.

## 10. Sequence: checkout → payment → webhook/return → activation → receipt → tracking

Moyasar path (the only path that runs through the provider port).

```mermaid
sequenceDiagram
  autonumber
  participant C as Customer browser
  participant W as apps/web (actions, routes)
  participant D as PostgreSQL (packages/db)
  participant M as Moyasar
  participant R as Reconcile worker (2 min)
  participant G as Messaging webhook
  participant T as Tracking worker (1 min)
  participant A as Ad / analytics platforms

  C->>W: Submit checkout form (Server Action)
  W->>D: Quote on server, create order pending_payment, stamp consent + attribution
  W-->>C: Redirect to order page (public token)
  C->>W: Pay now (payOrder)
  W->>D: Insert payment_attempt (deadline)
  W->>M: POST /invoices (Basic auth, 10 s, no retry)
  M-->>W: Invoice id + hosted URL
  W-->>C: Redirect to hosted page
  C->>M: Pay (card, mada or Apple Pay on Moyasar's page)

  par Webhook
    M->>W: POST /api/payments/webhooks/moyasar (secret_token in body)
    W-->>M: 200 immediately
    W->>M: GET invoice and payments (source of truth)
  and Browser return
    M-->>C: Redirect to /checkout/orders/{token}/return
    C->>W: Load return page
    W->>M: GET invoice and payments (verifyOrderPayment)
  and Safety net
    R->>D: Claim due attempts
    R->>M: GET invoice and payments
  end

  W->>D: markOrderPaid under order lock (amount + currency match, unique payment id)
  Note over W,D: Same transaction: membership or digital enrollment activated once, digital_delivery rows, tracking_outbox rows
  W->>G: Receipt message (after settlement, 5 s, best effort, recorded in audit_logs)
  W-->>C: Order page shows paid, browser purchase event with id purchase.ORDER_ID
  C-->>A: Browser tag (consent required)
  T->>D: Claim outbox rows (lease + token)
  T->>A: Server conversion with the same event id (10 s, retry with back-off, max 6)
  T->>D: Record attempt outcome
```

Differences for other paths: **Tabby / Tamara** skip `payment_attempt` and reconciliation, and settle from the webhook only (503/404 make the provider retry); **wallet** settles synchronously inside one transaction with no external call; **wallet top-up** is settled from the webhook's unknown-reference branch or on return to `/account`.

## 11. Observations

1. **Instalment providers bypass the payment engine**: no attempt record, no reconciliation, Tamara capture missing (`web/server/payments/bnpl-runtime.ts`; EA-002, EA-003, EA-095). Recovery depends entirely on provider webhook retries.
2. **The Tabby webhook is unauthenticated** (`bnpl-runtime.ts:158`). The design compensates by re-reading the payment at the provider before any capture, but any caller who knows a payment id can trigger provider calls and a capture attempt, bounded only by the in-memory per-IP limiter.
3. **Receipt sending is not atomic** and can duplicate under concurrency (`web/server/messaging/order-receipt.ts:31-33`); webhook and return page can both reach it.
4. **Sign-in e-mail failures are silent**: no log, no retry, no test (`web/server/online/auth-actions.ts`). For a paying member this is the account-recovery path.
5. **Messaging and mail are synchronous best-effort calls with no queue**, unlike conversions which have a transactional outbox. OTP delivery failure blocks login with no fallback channel.
6. **Two delivery connectors are dead configuration**: `nadaro` / `daftra` rows are created at settlement (`packages/db/src/commerce/digital.ts:49-50`) but their variables are not deployable and the worker has no timer (§3.3).
7. **Instalment checkout sends name, mobile and e-mail to the provider**, while the card path sends none; the privacy notice should reflect both (`packages/payments/src/bnpl/clients.ts`).
8. **Meta receives client IP and user agent server-side** (`packages/tracking/src/payloads/meta.ts:49-50`); consent gating exists, but this is a distinct PII category to record.
9. **Scan features depend on two public CDNs at runtime without integrity pinning** (`web/features/online/form-scan-vision.ts:7-11`).
10. **Moyasar invoice creation has no idempotency key**; the mitigation is "no retry + orphan-session search" (`packages/payments/src/moyasar/http.ts`, `timing.ts`). This rests on behaviour marked `needs_sandbox_verification` in `port.ts`.
11. **The code anticipates another system (the CRM is named as the example) on the same Moyasar merchant account** (`packages/payments/src/notify.ts:14`): its webhooks would reach this application and be ignored by reference lookup. Whether the account is actually shared is not determinable from the repository.
12. **Rate limits for webhooks and payment start are per process** (`web/server/payments/throttle.ts`), so they reset on every deploy or restart.

## 12. Not determined

- Whether any integration is enabled in production, and with which accounts or modes (environment values are not in the repository).
- Real provider behaviour: no sandbox transcript exists for Moyasar, Tabby or Tamara; retry cadence of provider webhooks is taken from code comments, not from observation.
- The identity and contract of the messaging gateway, the mail API in use, and the `nadaro` / `daftra` endpoints.
- Platform-side de-duplication results (Meta, TikTok, Snapchat, GA4) for the shared event id.
- Whether provider dashboards have the webhook URLs registered.
