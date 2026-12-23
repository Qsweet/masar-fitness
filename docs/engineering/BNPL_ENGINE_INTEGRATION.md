# BNPL (Tabby / Tamara) inside the payment engine

Status: IMPLEMENTED and tested locally on 2026-12-23 against an in-memory provider simulator and a real PostgreSQL. Not deployed. **Nothing here was exercised against a Tabby or Tamara sandbox.** Findings: EA-002, EA-003, EA-012, EA-013, EA-095, EA-106.

## 1. How the engine works (Moyasar, unchanged)

| Concern          | Where                                                       | Rule                                                                                                                       |
| ---------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Start            | `packages/payments/src/start.ts`, `db/payments/attempts`    | Order row `FOR UPDATE`; insert attempt `created`; provider call outside the transaction; then `pending` or `failed`        |
| One live attempt | `payment_attempt_is_live()`, triggers on `payment_attempts` | Partial unique rule per order; attempt amount and currency must equal the order; same provider resumes, another is refused |
| Settlement       | `sync.ts` → `applyProviderSnapshot`                         | Two-minute database lease; provider read; observe; `markOrderPaid` under the order lock; record settlement once            |
| Idempotency      | `orders.paid_provider_payment_id`, `settled_at IS NULL`     | A repeated payment is `replayed`; incidents are unique per `(attempt_id, kind)`                                            |
| Reconciliation   | `reconcile.ts`, `scripts/reconcile.ts`                      | Advisory lock, back-off from 2 to 30 minutes, daily recheck of settled attempts for 7 days                                 |
| Expiry           | `expireDueOrders`, order triggers                           | An order with a live attempt is neither expired nor cancelled                                                              |

States: `created → pending → (authorized) → captured`, or `failed / expired / voided / refunded`.

Before this change Tabby and Tamara created no attempt. Reconciliation, the return page, the wallet and order expiry could not see them.

## 2. Target state (implemented)

- `createTabbyProvider` / `createTamaraProvider` (`packages/payments/src/bnpl/adapter.ts`) implement the same `PaymentProvider` port. `startPayment`, `syncAttempt` and `runReconcile` are shared.
- `provider_session_id` is the id the provider is read by: Tabby `payment.id`, Tamara `order_id`. It is also the order's `paid_provider_payment_id`, as before.
- The optional port method `syncSession(bound)` reads, then completes an approved payment (Tabby capture, Tamara authorise) only when the order reference, amount and currency match and the order is still payable. Otherwise it completes nothing and an incident is opened.
- Webhooks look the attempt up by provider and reference, then run `syncAttempt`. Busy or unreadable provider: 503, so the provider retries. The body never decides anything.
- The return page syncs the attempt with its own provider, so a lost webhook does not matter.
- Another payment method: the existing Moyasar rule applies, **block** (`payment.attempt_in_progress`). Before a card, instalment or wallet payment is refused, the open attempt is read from its provider once, so a session the provider has already ended releases the order at once, and one already paid is settled (and its receipt sent) instead.
- The order page and `/online` offer the open session's own provider as the primary "continue" button. Pressing another method while the session is open returns with a notice that names the reason.
- A live attempt the provider refuses to read (401, 404, outage) one hour past its deadline opens a `stuck_pending` incident for staff. This also applies to Moyasar attempts.
- Sessions opened by the old image have no attempt. They keep the previous webhook path, which now refuses to capture if the order has a live attempt.

Customer-visible difference: after abandoning an instalment page, other methods are refused until the provider reports the session ended. For Tabby that is about 30 minutes after creation (the session expires at 20, the payment becomes `EXPIRED` about 10 minutes later). For Tamara a `new` order expires 30 minutes after creation. The start also needs `PAYMENTS_MIN_PAYMENT_MINUTES`, and is refused when the order's remaining time is too short.

## 3. Data model

One additive migration, `20261225090000_payment_attempt_resume_url`: nullable `payment_attempts.resume_url` with an https check. Neither provider's read response returns the checkout URL, and a live attempt blocks a second session, so the customer needs the way back. `provider` was already open text. The URL is never logged.

## 4. Deployment

1. Apply the migration (part of the normal start-up).
2. Set `PAYMENTS_MIN_PAYMENT_MINUTES`. Without it no instalment session starts.
3. Install the reconcile and expire timers (EA-017) **before** enabling keys. Without reconcile, an abandoned session keeps its order pending.
4. Tabby header, in this order: register the webhook with a header, then set `TABBY_WEBHOOK_HEADER_NAME` and `TABBY_WEBHOOK_HEADER_VALUE` (32+ characters). Set before registration, genuine notifications get 401; set partially, Tabby is disabled.
5. Webhook events. Tabby: ask the Tabby team to enable the optional `expire` event for the store. Tamara: in the partner portal, select the declined, expired and cancelled events as well as approved. Without them nothing frees an abandoned order until the customer returns, tries to pay again, or reconciliation runs.
6. Leave `TABBY_API_BASE` empty (KSA default) and check that the server's `deploy/.env` carries no old `https://api.tabby.ai`: it would override the default.
7. Resolve the payload gaps in section 6.1, and confirm with Tamara whether auto-authorise and auto-capture are on.

### 4.1 Tamara Partners Portal webhook (observed 2026-12-23, owner screenshots)

- The owner's Tamara account already has ONE Order webhook, pointing at a PHP endpoint of another system (not this application), with events Approved, Declined, Authorised, Canceled, Captured, Expired. `Refunded` is not selected.
- Do not edit or delete that entry: another system may depend on it. Removing it is the owner's decision.
- This application sends its own notification URL with every checkout session (`<SITE_URL>/api/payments/webhooks/tamara`). NOT VERIFIED: whether Tamara notifies the per-session URL, the portal URL, or both. Settle this in Sandbox.
- At deployment, ADD a second Order webhook for this application (same events, plus Refunded when refunds exist, no headers). Do not add it before this batch is deployed: the live image can send a duplicate receipt when a notification arrives twice (EA-106).

## 5. Rollback to `79f2c9e`

The old code was run from a worktree of `79f2c9e` against the migrated test database: see section 7. The extra column is ignored by it.

The old image can settle a BNPL webhook on its own path, but cannot reconcile or return-sync BNPL attempts, and its card flow would see them as another provider's live attempt. It also calls `api.tabby.ai` with no setting to change it, which is the wrong region for this account: keep Tabby off on that image. So, before rolling back:

1. Stop new sessions while keeping settlement possible. There is no "no new starts" switch: removing the keys also stops reconciliation in the same environment. Remove the keys from `deploy/.env`, recreate the container, then run the reconcile command by hand with the keys passed to that one process (`docker compose exec -e NAME ...`). The timer uses the container's environment, so it does not cover BNPL once the keys are gone. This drain was not rehearsed on Docker.
2. Wait until this read-only query returns no rows:

   ```sql
   SELECT id, order_id, provider, status, created_at FROM payment_attempts
   WHERE provider IN ('tabby', 'tamara') AND payment_attempt_is_live(status, settled_at);
   ```

3. The query may never become empty on its own: an attempt whose capture was refused stays `authorized`, and one the provider refuses to read stays `pending`. Resolve those in the provider portal (capture, cancel or let expire; fix the key if reads fail), then run reconciliation again.
4. Roll back. Do not drop the column. After rolling forward, an order the old image settled is recorded as `replayed` (tested).

## 6. Provider facts

"Verified" means read in the official public documentation on 2026-12-23, not observed.

| Fact                                                                                                                                        | Status       | Source                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tabby statuses `CREATED, AUTHORIZED, CLOSED, REJECTED, EXPIRED`; `CLOSED` also covers a cancellation without capture                        | VERIFIED     | [Payment statuses](https://docs.tabby.ai/pay-in-4-custom-integration/payment-statuses)                                                                                                             |
| Tabby capture only from `AUTHORIZED`; `reference_id` is the idempotency key; 20-minute default session                                      | VERIFIED     | [Payment processing](https://docs.tabby.ai/pay-in-4-custom-integration/payment-processing)                                                                                                         |
| Tabby create response carries `payment.id`                                                                                                  | VERIFIED     | [Create a session](https://docs.tabby.ai/api-reference/checkout/create-a-session)                                                                                                                  |
| Tabby webhook authentication is an optional static header registered with the webhook; no body signature is described                       | VERIFIED     | [Webhooks](https://docs.tabby.ai/pay-in-4-custom-integration/webhooks), [Register](https://docs.tabby.ai/api-reference/webhooks/register-a-webhook), [FAQ](https://docs.tabby.ai/introduction/faq) |
| Tamara order statuses, and `authorised` "can consider the order as paid"                                                                    | VERIFIED     | [Status flow](https://docs.tamara.co/docs/online-order-status-flow), [Order details](https://docs.tamara.co/reference/getorderdetails)                                                             |
| Uncaptured Tamara orders are not settled to the merchant; auto-capture 21 days after authorisation                                          | VERIFIED     | [Direct online checkout](https://docs.tamara.co/docs/direct-online-checkout), [Authorise](https://docs.tamara.co/reference/authoriseorder)                                                         |
| Tamara capture requires `shipping_info.shipped_at` and `shipping_info.shipping_company`                                                     | VERIFIED     | [Capture](https://docs.tamara.co/reference/captureorder)                                                                                                                                           |
| Tamara webhook JWT (HS256) and retry schedule                                                                                               | VERIFIED     | [Webhook subscription](https://docs.tamara.co/docs/webhook-subscription)                                                                                                                           |
| Tabby payment becomes `EXPIRED` about 30 minutes after creation (20 plus about 10)                                                          | VERIFIED     | [Payment processing](https://docs.tabby.ai/pay-in-4-custom-integration/payment-processing)                                                                                                         |
| Tabby `expire` webhook is optional and enabled by the Tabby team                                                                            | VERIFIED     | [Webhooks](https://docs.tabby.ai/pay-in-4-custom-integration/webhooks)                                                                                                                             |
| Tamara webhook events are chosen in the partner portal; declined, expired and cancelled events exist                                        | VERIFIED     | [Webhook subscription](https://docs.tamara.co/docs/webhook-subscription), [Event list](https://docs.tamara.co/reference/getting-started-with-webhooks)                                             |
| Tabby hosts: KSA `api.tabby.sa` and `checkout.tabby.sa`, UAE `api.tabby.ai` and `checkout.tabby.ai`; a cross-region call may return 404/403 | VERIFIED     | [Create a session](https://docs.tabby.ai/api-reference/checkout/create-a-session)                                                                                                                  |
| Tabby captures the remainder itself after 21 days; only captured payments are settled; refund only from `CLOSED`, within 180 days           | VERIFIED     | [Payment processing](https://docs.tabby.ai/pay-in-4-custom-integration/payment-processing)                                                                                                         |
| Tabby retries a non-200 webhook up to 4 more times, 1-minute timeout; 8 published source addresses                                          | VERIFIED     | [Webhooks](https://docs.tabby.ai/pay-in-4-custom-integration/webhooks)                                                                                                                             |
| Tamara retries a webhook at 1, 3, 10, 25 and 60 minutes, then stops                                                                         | VERIFIED     | [Webhook subscription](https://docs.tamara.co/docs/webhook-subscription)                                                                                                                           |
| Tamara `approved` not authorised within 72 hours expires; auto-authorise and auto-capture exist as account options                          | VERIFIED     | [Status flow](https://docs.tamara.co/docs/online-order-status-flow), [Direct online checkout](https://docs.tamara.co/docs/direct-online-checkout)                                                  |
| How to enable those Tamara options, and how the "90 days, expired" rule interacts with the 21-day auto-capture                              | NOT VERIFIED | Not explained                                                                                                                                                                                      |
| An idempotency key for creating a session, either provider                                                                                  | NOT VERIFIED | None documented; the engine's one-live-attempt rule limits duplicates on our side                                                                                                                  |
| What to send as `shipping_company` for memberships and digital goods                                                                        | NOT VERIFIED | Not documented                                                                                                                                                                                     |
| Meaning of Tamara `X-Idempotency-Key`                                                                                                       | NOT VERIFIED | Named without semantics                                                                                                                                                                            |
| That either checkout payload is accepted: both omit documented required fields (section 6.1)                                                | NOT VERIFIED | Payloads unchanged here                                                                                                                                                                            |
| How fast Tabby reports `EXPIRED` after a customer cancels                                                                                   | NOT VERIFIED | Not stated                                                                                                                                                                                         |
| Cancelling an open online session, either provider                                                                                          | NOT VERIFIED | Documented for Tabby POS only; not used                                                                                                                                                            |
| Real sandbox or live behaviour of any of the above                                                                                          | NOT VERIFIED | No provider call was made                                                                                                                                                                          |

### 6.1 Our calls against the documentation (2026-12-23)

**Tabby capture: conforms.** Sent only after `AUTHORIZED` is read, in the same sync. `reference_id` is `capture-<order reference>`, stable across retries. A 400 or 409 is followed by a re-read, so a payment already captured settles without a second capture.

**Tabby base: `https://api.tabby.sa` by default** (Decision 139-A). Create, retrieve and capture all use the configured base. The CSP `form-action` origin follows it; it was fixed to `checkout.tabby.ai`, which would have blocked the redirect to the KSA page.

**Tabby create session: incomplete.**

| Missing required field                                | What we hold                   | Needed                                                                                   |
| ----------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------- |
| `payment.buyer_history.registered_since`              | The customer's creation date   | Provider: is a first-time guest's date acceptable?                                       |
| `payment.shipping_address` (`city`, `address`, `zip`) | Nothing: we collect no address | Provider: what to send for a membership or digital programme; no exemption is documented |
| `payment.buyer.email` on club orders                  | Collected for Yalla Start only | Owner: collect it at club checkout, or provider: may it be omitted?                      |

`item.category` is sent (`Fitness & Coaching`); whether the value is accepted is not verified.

**Tamara create checkout: incomplete.**

| Missing required field | Note                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shipping_amount`      | 0 is allowed by the schema                                                                                                                              |
| `tax_amount`           | "If additionally applied"; our prices include VAT, so the provider should confirm 0                                                                     |
| `risk_assessment`      | Requires `is_premium_customer`, `account_creation_date`, `total_order_count`, `date_first_paid`, `date_last_paid`; first-time buyers have no paid dates |
| `platform`             |                                                                                                                                                         |
| `is_mobile`            | The start request does not pass the device today                                                                                                        |

Every required item field is sent, with the order reference as `sku`. `description` and `country_code` are sent. `shipping_address` is optional for digital services. `consumer.last_name` is sent as `.` because we hold one name field.

No values were invented. Until the answers arrive, the provider may reject session creation, and the customer then sees the existing "could not open" notice.

**Webhook replies.**

| Our reply                     | When                                                            | Tabby              | Tamara             |
| ----------------------------- | --------------------------------------------------------------- | ------------------ | ------------------ |
| 200                           | Settled, ignored, or refused with an incident                   | Done               | Done               |
| 503                           | Another sync is running, provider unreadable, our database down | Retried            | Retried            |
| 404 / 503                     | Unknown order                                                   | 404, retried       | 503, retried       |
| 401, 400, 404 (disabled), 429 | Bad header or token, bad body, no keys, rate limit              | Retried, then lost | Retried, then lost |

One notification makes at most 4 provider calls of 8 seconds each, inside Tabby's 1-minute limit. A notification lost after the last retry is recovered by the return page or reconciliation. The published Tabby addresses are not enforced: the header is the documented check, and the address list may change.

## 7. Tests

- `packages/payments/src/bnpl/engine.integration.test.ts`: both providers on PostgreSQL.
- `apps/web/src/server/payments/bnpl-flow.integration.test.ts`: start, webhook, return page, wallet, rollback and roll-forward.
- `apps/web/src/server/payments/pay-switch.integration.test.ts`: switching method from the order page, `/online` and the wallet.
- Unit: `payment-panel.test.ts`, `readings.test.ts`, `webhook-auth.test.ts`, `scripts/providers.test.ts`, `verify-review.test.ts`.
- Old image code (`79f2c9e`, from a worktree; the image itself was not booted): `db:migrate` reports nothing pending on the migrated database; its `packages/payments` integration tests pass 28/28; its `packages/db` payments and commerce tests pass 197/200. The same three fail with the old code on a database migrated by the old code alone, so they are not caused by this migration.

The simulator encodes our reading of the documentation. It cannot prove provider behaviour.

## 8. Open

1. **Tamara capture is not implemented** (EA-002). Provider: what shipping values apply to a membership? Owner: is auto-capture enabled on the merchant account? Until then, money arrives through a manual capture in the Tamara portal or the documented 21-day auto-capture.
2. Sandbox run for both providers before enabling keys.
3. Without the Tabby header configured, the endpoint relies on re-reading the payment. The database lease limits reads for known attempts across processes; unknown ids are limited only by the in-memory limiter. The repository has no persistent rate limiter.
4. Duplicate receipt under concurrency (EA-106) is unchanged and applies to BNPL too.
5. A reversal found after settlement opens an incident; it does not revoke the membership (EA-045).
6. **Tamara activation precedes the money.** The membership is activated at `authorised`, before any capture. This was already so; the return page and reconciliation can now trigger it too. Settled attempts are re-read daily for 7 days only, so the system never learns whether the money was captured (auto-capture is documented at 21 days). Owner: accept this, or require capture before activation?
7. A partial cancellation at Tamara after settlement (`updated`) opens no incident. Staff see it only in the Tamara portal.
8. Deploy-window race, sessions opened by the old image only: `findBnplOrder` checks for a live attempt without locking the order. If a customer starts a new payment between that check and the capture, both could be charged. The window closes when the old sessions end (about 30 minutes). Avoid it by deploying the new image before any key is set.
9. If keys change from test to live (or the reverse), attempts of the other mode are skipped, not read, and open no incident. Drain them first, as in section 5.
10. Refunds are not implemented for either provider (EA-045).
11. The Tabby settlement report gains a Payment ID column from January 2027. Nothing in this repository imports that report.
