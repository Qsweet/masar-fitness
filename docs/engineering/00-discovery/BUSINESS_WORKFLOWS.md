# Business Workflows (Phase Zero discovery)

**Baseline:** repo `masar-fitness`, branch `claude/engineering-audit-v1`, commit `6c75049`.
**Products:** MastersWay club memberships, and Yalla Start digital programme under `/online`. Both run in one Next.js app on one database.
**Method:** code paths traced by reading the source at this commit. Nothing was executed: no build, no server, no test run, no provider call. "Tested in" means a test file exists that asserts the behaviour; it is not a claim that the suite is green at this commit (the audit recorded a partly red baseline, EA-031).
**Rules:** every business rule below cites code or a decision number in `docs/DECISIONS.md`. Finding ids `EA-nnn` come from `docs/audit/ENGINEERING_AUDIT.md` (written at `3016e2a`); where the code at `6c75049` differs from the audit status it is stated.

Status vocabulary per workflow: **VERIFIED BY TEST** (automated tests cover the main path and its failure paths), **PARTIALLY TESTED**, **UNTESTED**.

Path shorthand: `web/` = `apps/web/src/`, `db/` = `packages/db/src/`, `domain/` = `packages/domain/src/`, `pay/` = `packages/payments/src/`.

## 0. Summary

| #   | Workflow                                   | Exists?                       | Status           | Open defects                           |
| --- | ------------------------------------------ | ----------------------------- | ---------------- | -------------------------------------- |
| 1   | Customer OTP login / logout / session      | Yes                           | PARTIALLY TESTED | EA-008 (rest), EA-043                  |
| 2   | Club membership purchase                   | Yes                           | VERIFIED BY TEST | EA-016, EA-063                         |
| 3   | Yalla Start programme purchase             | Yes                           | PARTIALLY TESTED | EA-021, EA-041, EA-080, EA-017         |
| 4   | Store / product purchase                   | No product store (perks only) | n/a              | see §15                                |
| 5   | Coupon and invalid coupon                  | Yes                           | VERIFIED BY TEST | EA-080                                 |
| 6   | Wallet top-up and pay-from-wallet          | Yes                           | PARTIALLY TESTED | EA-015, EA-095                         |
| 7   | Moyasar hosted payment + webhook + return  | Yes                           | VERIFIED BY TEST | EA-044                                 |
| 8   | Tabby                                      | Yes (outside payment engine)  | PARTIALLY TESTED | EA-003, EA-012, EA-095                 |
| 9   | Tamara                                     | Yes (outside payment engine)  | PARTIALLY TESTED | EA-002, EA-003, EA-095                 |
| 10  | Failed / cancelled / expired payment       | Yes                           | VERIFIED BY TEST | EA-063                                 |
| 11  | Duplicate, delayed, out-of-order webhook   | Yes                           | VERIFIED BY TEST | EA-106                                 |
| 12  | Refunds                                    | **No flow**                   | UNTESTED         | EA-045                                 |
| 13  | Membership freeze / unfreeze               | Yalla Start: cosmetic only    | UNTESTED         | **EA-006**                             |
| 14  | Renewal                                    | Partly                        | PARTIALLY TESTED | EA-046, EA-027                         |
| 15  | Partner perk claim and portal redemption   | Yes                           | PARTIALLY TESTED | EA-048 (rest), EA-097, EA-050          |
| 16  | Admin order management and manual payment  | Yes                           | VERIFIED BY TEST | none open in this flow                 |
| 17  | Abandoned checkout recovery                | Manual (staff) only           | UNTESTED         | EA-099                                 |
| 18  | Safety gate and survey (digital programme) | Yes                           | PARTIALLY TESTED | **EA-004**, **EA-005**, EA-028, EA-060 |
| 19  | Receipts and notifications                 | Yes                           | PARTIALLY TESTED | EA-106, EA-094, EA-062                 |
| 20  | Tracking / purchase event emission         | Yes                           | VERIFIED BY TEST | none open in this flow                 |

## 1. Customer OTP login, logout, session

Files: `web/server/account/actions.ts`, `db/account/otp-session.ts`, `web/server/account/session.ts`.

1. Customer submits a Saudi mobile. `parseSaudiMobile` validates it (`actions.ts:95`).
2. Club is resolved with `club.findFirst()` (`actions.ts:105`); the customer is looked up by `(club_id, phone)`.
3. Unknown number: the same "if registered, a code was sent" reply, no code issued (`actions.ts:119-127`). There is no sign-up: a customer row only exists after a first order (§2 step 4).
4. Known number: `issueCustomerOtpChallengeAfterCooldown` takes an advisory lock on `(club, phone)`, refuses if a challenge was issued in the last 60 s, else stores the SHA-256 of a 6-digit code valid 5 minutes (`otp-session.ts:59-76`).
5. Code is sent by `sendCustomerMessage` (webhook transport). If the gateway is not configured the action reports failure (`actions.ts:72-79`).
6. Verify: one conditional `UPDATE ... attempts < 5 RETURNING` reserves an attempt on the newest live challenge, then a constant-time digest comparison, then a single-use consume (`otp-session.ts:87-129`).
7. Success creates a `customer_sessions` row (token digest only, 30 days) and sets the HttpOnly cookie `masar_customer_session` (`session.ts:16-25`).
8. Logout sets `revoked_at` and deletes the cookie (`session.ts:28-39`).

```mermaid
sequenceDiagram
  participant C as Customer
  participant A as account/actions
  participant DB as PostgreSQL
  participant M as Messaging webhook
  C->>A: requestMemberOtpAction(phone)
  A->>DB: find customer (club, phone)
  alt unknown number
    A-->>C: generic "sent if registered"
  else known
    A->>DB: advisory lock + cooldown check + insert challenge (digest)
    A->>M: send code
    A-->>C: generic "sent if registered"
  end
  C->>A: verifyMemberOtpAction(phone, code)
  A->>DB: UPDATE attempts+1 WHERE attempts < 5 RETURNING digest
  A->>DB: consume challenge once
  A->>DB: insert customer_sessions (token digest, 30 d)
  A-->>C: Set-Cookie masar_customer_session
  C->>A: signOutMemberAction
  A->>DB: revoked_at = now
```

- **Tested in:** `db/account/otp-session.integration.test.ts` (50 parallel guesses, single-use, expiry, cooldown race), `web/server/account/actions.test.ts` (preview gating, gateway down, cooldown, no enumeration). No browser test for `/account`.
- **Defects:** EA-008 atomic limit is fixed at this baseline (`otp-session.ts:93-102`); no per-IP or global cap remains. EA-043 (account enumeration) is closed outside preview by the generic reply, but the timing difference (message send only for known numbers) was not measured. The DB CHECK still allows `attempts <= 10` while the code limit is 5.
- **Status:** PARTIALLY TESTED (logic and concurrency covered; no end-to-end test of cookie, logout or the account page).

## 2. Club membership purchase

Files: `web/server/cart/actions.ts`, `web/server/checkout/actions.ts`, `web/server/checkout/place-order.ts`, `db/commerce/create-order.ts`, `web/server/payments/actions.ts`, `db/commerce/mark-order-paid.ts`, `db/commerce/membership-write.ts`.

1. Plan grid: "buy now" posts `addToCart`; the cart is a cookie holding one membership slug, a second plan replaces the first (`cart/actions.ts:50-57`).
2. Checkout form posts `submitCheckout`: feature flag, IP throttle, form schema, buyer name + mobile, optional coupon, per-mobile throttle (`checkout/actions.ts:26-47`).
3. `createOrder` runs one transaction: advisory lock on the idempotency key, replay if the key exists with the same fingerprint, catalogue versions locked `FOR SHARE`, promotions locked `FOR UPDATE`, customer row ensured and locked, policy blockers checked (decision 32: no order if payment window or start rule is unset), server-side price compared to the quoted total (`create-order.ts:205-240`).
4. The order is inserted `pending_payment` with snapshot items and discounts, `expires_at = created_at + club window` (`domain/commerce/lifecycle/order-state.ts:69-77`). Max 3 pending orders per customer (`web/config/checkout.ts:7`, decision 40).
5. Tracking consent and attribution are stamped; the cart is emptied; redirect to `/checkout/orders/<public_token>` (decision 39).
6. "Pay now" posts `payOrder` and continues in §7 (Moyasar), §8/§9 (BNPL) or §6 (wallet).
7. Settlement (`settleInTransaction`): lock order, `decideSettlement`, write `paid_*` once, enqueue purchase conversions, create the membership, mark `fulfilled` (`mark-order-paid.ts:195-234`).
8. Membership start (`decideMembershipStart`, `domain/commerce/lifecycle/membership-period.ts`): rule `on_payment` and no live membership gives `active` with `starts_on` = payment day in club time zone and `ends_on` = start + paid + bonus months (decision 36); a live membership or rule `on_first_visit` gives `scheduled` with no dates (decision 35).

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Web (server actions)
  participant DB as PostgreSQL
  participant P as Payment path (§6-§9)
  C->>W: addToCart(slug)
  C->>W: submitCheckout(name, mobile, coupon, idempotency key)
  W->>DB: createOrder tx (locks, price check, snapshot)
  DB-->>W: order pending_payment + public_token
  W-->>C: redirect /checkout/orders/token
  C->>W: payOrder(token, method)
  W->>P: start payment
  P-->>DB: verified payment -> settleInTransaction
  DB-->>DB: paid -> membership row -> fulfilled (one tx)
  W-->>C: order page shows paid + membership
```

- **Tested in:** `apps/web/e2e/checkout.spec.ts`, `apps/web/e2e/payments.spec.ts`, `apps/web/e2e/plan-picker-checkout.spec.ts`, `db/commerce-create-order.integration.test.ts`, `db/commerce-concurrency.integration.test.ts`, `db/commerce-mark-paid.integration.test.ts`, `db/commerce-month-arithmetic.integration.test.ts`, `domain/commerce/lifecycle/*.test.ts`, `web/server/checkout/*.test.ts`, `web/server/cart/*.test.ts`.
- **Defects:** EA-016 (payment UI promises that do not happen), EA-063 (inactive order shows "awaiting payment" with pay buttons). The buyer's mobile is not verified at checkout (stated in `checkout/actions.ts:24`).
- **Status:** VERIFIED BY TEST (with the fake provider; no live or sandbox provider run).

## 3. Yalla Start programme purchase

Files: `web/server/online/offers.ts`, `web/server/online/purchase-actions.ts`, `db/commerce/digital.ts`, `web/server/online/auth.ts`, `web/server/online/auth-actions.ts`, `web/features/online/store-payment.tsx`.

1. Landing shows the approved offer (`digital_offers` row for the product version) and a quote.
2. Stepper posts `buyOnline`: sales flag, IP throttle, form schema (slug, version, idempotency key, quoted amount, terms version, email, name, mobile, coupon, agreement = yes, adult = yes) (`purchase-actions.ts:40-55,114-123`).
3. The quote is re-checked against the live offer (version, terms, amount); a coupon is re-priced with `quoteCart` (`purchase-actions.ts:90-112`). Minimum total 100 halalas.
4. `createOrder(... digital: {versionId, email, termsVersion})` creates the order and a `digital_enrollments` row with `terms_accepted_at` (`digital.ts:10-37`).
5. Tracking is stamped; gender, age bracket, activity, goal, weight, days and (for women) `stage` are seeded into the sealed profile if present in the form (`online/checkout-profile.ts:23-46`); a purchase cookie holding the order token is set; redirect to `/online/payment`.
6. `startOnlinePayment` starts Moyasar (§7) or BNPL (§8/§9) with return URL `/online/status`.
7. `/online/status` calls `verifyOrderPayment` (`store-payment.tsx:22`).
8. Settlement grants access in the same transaction: `granted_at = paid_at`, `expires_at = paid_at + access_days x 24h`, three `digital_delivery` rows (`nadaro`, `daftra`, `activation`) (`digital.ts:39-55`); order becomes `fulfilled`.
9. `enterAfterPayment` issues a session from the purchase cookie if the enrolment is active (`auth-actions.ts:89-104`). Later logins use an emailed one-time link (`sendSignIn`, `activate`).
10. Member lands on `/online/today`; the survey is in §18.

```mermaid
sequenceDiagram
  participant C as Visitor
  participant O as online/purchase-actions
  participant DB as PostgreSQL
  participant G as Provider
  C->>O: buyOnline(form)
  O->>DB: re-check offer + quote
  O->>DB: createOrder + digital_enrollments (terms accepted)
  O-->>C: purchase cookie, redirect /online/payment
  C->>O: startOnlinePayment(method)
  O->>G: hosted session
  G-->>C: redirect /online/status
  C->>O: status page -> verifyOrderPayment
  O->>DB: settle -> grant access (granted_at, expires_at) -> fulfilled
  C->>O: enterAfterPayment
  O->>DB: insert digital_auth_proofs (session)
  O-->>C: /online/today
```

- **Tested in:** `db/digital-programs.integration.test.ts` (grant once, delivery rows, no club membership), `domain/online/enrollment-state.test.ts`, `web/server/online/checkout-profile.test.ts`, `web/server/online/config.test.ts`, `web/features/online/landing-*.test.ts`. No browser test for `/online` (EA-036).
- **Defects:** EA-021 (post-payment entry breaks when the host differs from `SITE_URL`), EA-041 (order token acts as a durable credential), EA-080 (coupon without price preview), EA-017/EA-047 (delivery queue has no scheduler: `digital:dispatch` exists in `packages/db/package.json` but no systemd unit under `deploy/`), EA-059 (minors: a checkbox only).
- **Status:** PARTIALLY TESTED.

## 4. Coupon application and invalid coupon

1. Coupon text is normalised by `parseCouponCode`; shape `^[A-Z0-9]{3,32}$` (CHECK `promotions_code_shape`).
2. Quote and order creation load candidate promotions, lock them `FOR UPDATE`, and count active redemptions (`order_discounts` rows whose order is not expired or cancelled) against total and per-customer limits (decision 30, 43).
3. Trigger `order_discounts_redemption_limit` recounts on insert, so a missed lock cannot exceed the limit.
4. Invalid, expired, exhausted or out-of-scope coupons all return one public message (decision 42); the price is shown without discount and no order is created.
5. A redeemed promotion's terms are frozen for editing (decision 69-8).

```mermaid
stateDiagram-v2
  [*] --> Entered
  Entered --> Rejected: malformed / unknown / expired / limit reached / wrong audience or scope
  Entered --> Quoted: valid under promotion lock
  Quoted --> Redeemed: order created (order_discounts row)
  Redeemed --> Released: order expired or cancelled
  Rejected --> [*]
```

- **Tested in:** `apps/web/e2e/checkout.spec.ts` (DEMO10 and invalid coupon cases), `db/commerce-quote-coupons.integration.test.ts`, `db/commerce-concurrency.integration.test.ts` (10 customers, limit 1), `db/promotions-admin*.integration.test.ts`.
- **Defects:** EA-080 (Yalla Start page). EA-011 (public store leaking shared codes) is recorded as fixed.
- **Status:** VERIFIED BY TEST.

## 5. Wallet top-up

Files: `web/server/wallet/actions.ts`, `web/server/payments/wallet-topup-settlement.ts`, `db/wallet/ledger.ts`.

1. Signed-in customer picks a preset amount (`isAllowedPreset`; DB CHECK 5 000 to 500 000 halalas).
2. `wallet_topups` row is created `pending` with a random idempotency key; a hosted Moyasar payment is created directly on the provider port (not through `payment_attempts`), expiry from `TOPUP_EXPIRY_MS` (`actions.ts:36-80`).
3. The customer pays on the provider page and returns to `/account`.
4. Settlement happens on either trigger: the Moyasar webhook whose reference matches no order attempt (`payments/webhook.ts:84-90`), or a visit to `/account`, which checks the customer's 3 newest pending top-ups (`wallet-topup-settlement.ts:111-132`).
5. `settleWalletTopupFromProvider` reads the session from the provider, requires a `paid` payment with exact amount and currency and no provider coupon, credits the ledger with the top-up's idempotency key, then flips the row to `settled` (`wallet-topup-settlement.ts:53-109`).
6. Without a real provider, a top-up is settled without payment only when preview shortcuts are explicitly allowed (`preview-mode.ts`, decision 131).

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as wallet/actions
  participant DB as PostgreSQL
  participant G as Moyasar
  C->>W: createWalletTopupAction(amount)
  W->>DB: insert wallet_topups (pending)
  W->>G: create hosted invoice
  G-->>C: pay, then return to /account
  par webhook
    G->>W: payment event (unknown order reference)
  and account visit
    C->>W: GET /account
  end
  W->>G: fetch session
  W->>DB: credit ledger (idempotency key) then topup = settled
```

- **Tested in:** `web/server/payments/wallet-topup-settlement.test.ts` and `web/server/wallet/topup-settlement.test.ts` (matching function), `web/server/wallet/actions.test.ts`, `domain/wallet/wallet.test.ts`. No integration test for a duplicated top-up webhook.
- **Defects:** EA-015 remainder: no periodic reconcile for `wallet_topups`; a paid top-up whose webhook is lost and whose owner does not revisit `/account` (or has more than 3 pending) stays uncredited. Top-up rows never move to `failed` or `expired`. Credit and status flip are two statements.
- **Status:** PARTIALLY TESTED.

## 6. Pay from wallet

Files: `web/server/wallet/pay-order.ts`, `web/server/wallet/actions.ts:212-243`.

1. Requires a customer session.
2. One transaction: lock the order by token `FOR UPDATE`; require same customer, `pending_payment`, not past `expires_at`.
3. Refuse if a live gateway attempt exists (`payment_attempt_is_live`).
4. Lock the wallet, debit the full order total (bonus balance rules in `debitWalletLedger`), ledger key `wallet-order:<orderId>`.
5. Call `settleInTransaction` with provider `masar_wallet`, payment id `wallet:<orderId>`. If settlement refuses, a thrown `WalletPaymentRollback` reverts the debit (`pay-order.ts:125-127`).
6. Receipt is sent after commit; its failure does not fail the payment.

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as payOrderFromWallet
  participant DB as PostgreSQL
  C->>W: pay(token)
  W->>DB: BEGIN, lock order
  alt not payable or live gateway attempt
    W-->>C: refused, nothing written
  else
    W->>DB: lock wallet, debit, ledger entry
    W->>DB: settleInTransaction
    alt settlement refused
      W->>DB: ROLLBACK (debit undone)
    else
      W->>DB: COMMIT (paid, membership, fulfilled)
    end
  end
```

- **Tested in:** `web/server/wallet/pay-order.integration.test.ts` (single debit, replay, concurrent calls, refusal rolls back, race with a gateway attempt), `web/server/admin/actions/sales-wallet.integration.test.ts` (admin credit + audit).
- **Defects:** EA-001 is fixed at this baseline. EA-095 open: Tabby and Tamara sessions create no attempt row, so step 3 cannot see them and an order can be collected twice (wallet + BNPL).
- **Status:** PARTIALLY TESTED (wallet path well covered; BNPL interaction untested and unprotected).

## 7. Moyasar (card, mada, Apple Pay) with webhook and return verification

As implemented this is the **hosted invoice** flow: the customer pays on the provider's page, so card, mada and Apple Pay are whatever the hosted page offers. No card data and no embedded form exist in this codebase (`pay/moyasar/adapter.ts:1-15`, `CLAUDE.md`). Method is recorded after the fact in `payment_attempts.method`.

1. `payOrder` (`web/server/payments/actions.ts:58-93`): flag, provider configured, IP and global throttles, order by token.
2. `startPayment` (`pay/start.ts:94-132`): `createPaymentAttempt` under the order lock inserts `created` with `deadline_at` before `orders.expires_at` (hard condition 1, decision 31); a second click reuses the live attempt.
3. Provider call outside any transaction: `POST /invoices` with amount, expiry, return URLs. Failure writes the attempt `failed` (`start_interrupted`, `provider_unreachable`, `provider_rejected`).
4. `markSessionOpened` moves the attempt to `pending` with the provider session id; customer is redirected to the hosted page.
5. **Return:** `/checkout/orders/<token>/return` calls `verifyOrderPayment` which runs `syncAttempt(..., "return")` on the latest attempt (`web/server/payments/verify.ts`). Nothing from the return URL is trusted.
6. **Webhook:** `POST /api/payments/webhooks/moyasar` (`web/server/payments/webhook.ts:155-182`): provider match (else 404), IP throttle (429), body limit (413), constant-time `secret_token` comparison and live/test mode check (401, 400), immediate 200, then processing after the response. The body is only a pointer to the attempt.
7. **Reconcile:** systemd timer every 2 minutes runs `runReconcile` (`pay/reconcile.ts`): fail interrupted starts, cancel sessions past deadline then read them, cancel orphan sessions, re-check settled attempts for later reversal.
8. All three triggers converge on `syncAttempt` (`pay/sync.ts`): take a sync lease, read the session from the provider with the secret key, `decideVerification`, apply the plan, and call `markOrderPaid` once.
9. Any refusal (amount, currency, order not payable, already paid, payment used elsewhere, provider coupon) opens a `payment_incidents` row; no automatic activation or refund (`domain/payments/incident.ts`).

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Web
  participant DB as PostgreSQL
  participant M as Moyasar
  C->>W: payOrder(token)
  W->>DB: attempt created (order lock)
  W->>M: POST /invoices
  W->>DB: attempt pending (session id)
  W-->>C: redirect to hosted page
  C->>M: pay
  par return
    M-->>C: redirect to return URL
    C->>W: GET return page
  and webhook
    M->>W: POST webhook (secret_token)
    W-->>M: 200
  and reconcile (2 min)
    W->>W: runReconcile
  end
  W->>DB: claim sync lease
  W->>M: GET /invoices/:id
  W->>DB: attempt captured, markOrderPaid once, settled_at
```

- **Tested in:** `apps/web/e2e/payments.spec.ts`, `pay/flow.integration.test.ts`, `pay/notify.integration.test.ts`, `pay/reconcile.integration.test.ts`, `db/payments-*.integration.test.ts`, `domain/payments/*.test.ts`, `web/server/payments/webhook.test.ts`.
- **Defects:** EA-044 (client address taken from the first `x-forwarded-for` value). EA-098: live mode was opened in code without a recorded decision. All tests use the fake provider or stubbed HTTP; sandbox behaviour of orphan-session search is marked `needs_sandbox_verification` in code.
- **Status:** VERIFIED BY TEST (against fakes; NOT verified in the provider sandbox).

## 8. Tabby

Files: `web/server/payments/bnpl-runtime.ts`, `web/server/payments/bnpl-settlement.ts`, `pay/bnpl/tabby-payment.ts`, `pay/bnpl/verify.ts`. Policy: decision 134.

1. `payOrder` or `startOnlinePayment` with `method=tabby` calls `startBnplPayment`: order must be `pending_payment` and SAR; a checkout session is created; no `payment_attempts` row is written (`bnpl-runtime.ts:70-106`).
2. Customer completes on Tabby and returns to the order page. The return page verifies only `payment_attempts`, so a Tabby payment is **not** verified on return.
3. Webhook `POST /api/payments/webhooks/tabby`: IP throttle, body limit, payment id taken from the body; **no header authentication** (decision 134 limits).
4. `verifyAndCaptureTabbyPayment` reads the payment from Tabby, loads our order by the reference in Tabby's answer, checks reference, amount, currency and payability **before** capture, captures with an idempotency key derived from the order, then re-reads. Settlement only when status is `CLOSED`, captures sum to the order total, and there is no refund (decision 134-2).
5. `settleVerifiedBnpl` calls `markOrderPaid`; a refusal opens an incident (unique per `(order_id, kind)` when there is no attempt).
6. Reply codes: 200 for processed, deliberately ignored or permanently refused; 503 for transient failure; 404 for an unknown order (decision 134-5).

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Web
  participant T as Tabby
  participant DB as PostgreSQL
  C->>W: pay (method=tabby)
  W->>T: create checkout (no attempt row)
  W-->>C: redirect
  C->>T: approve
  T->>W: webhook {id}
  W->>T: GET payment
  W->>DB: load order by reference, check amount/currency/payable
  W->>T: capture (idempotency key)
  W->>T: GET payment (verify CLOSED + captures = total)
  W->>DB: markOrderPaid or open incident
  W-->>T: 200 / 404 / 503
```

- **Tested in:** `pay/bnpl/*.test.ts`, `web/server/payments/bnpl-runtime.test.ts`, `bnpl-runtime-retry.test.ts`. All with a fake provider; nothing was run against the Tabby sandbox (decision 134).
- **Defects:** EA-003 (outside the payment engine: nothing protects the order from expiring during payment, no reconcile, no return verification), EA-012 remainder (unauthenticated webhook), EA-095. If the order expires while the customer is on Tabby, verification refuses before capture and opens an incident.
- **Status:** PARTIALLY TESTED.

## 9. Tamara

1. Start as in §8 step 1 with `method=tamara`.
2. Webhook `POST /api/payments/webhooks/tamara`: the JWT from the query string or `Authorization` header is verified against the notification token (signature, and `exp` when present) (`bnpl-runtime.ts:108-113,223-230`).
3. Only `order_approved` is processed; other events return 200 ignored.
4. Pre-check on our order (`tamaraPrecheck`, `bnpl-runtime.ts:182-200`): same payment already settled is ignored; another payment, non-payable order or non-SAR opens an incident.
5. `authoriseTamaraOrder` reads the Tamara order, binds it to our reference and total, calls authorise, and checks `status` and `authorized_amount` from the answer (decision 134-3).
6. Settlement at `authorised` or `fully_captured` with a matching amount. **No capture call exists**; actual collection depends on merchant-account settings (decision 134 limits).
7. Reply codes as §8, except an unknown order returns 503.

```mermaid
sequenceDiagram
  participant C as Customer
  participant W as Web
  participant T as Tamara
  participant DB as PostgreSQL
  C->>W: pay (method=tamara)
  W->>T: create checkout (no attempt row)
  C->>T: approve
  T->>W: webhook order_approved + JWT
  W->>W: verify JWT
  W->>DB: load order, pre-check
  W->>T: GET order, authorise
  W->>DB: markOrderPaid (no capture call) or incident
  W-->>T: 200 / 503
```

- **Tested in:** `pay/bnpl/tamara-jwt.test.ts`, `pay/bnpl/tamara-verify.test.ts`, `web/server/payments/bnpl-runtime-tamara.test.ts`, `bnpl-runtime-tamara-retry.test.ts`. Fake provider only.
- **Defects:** EA-002 remainder (activation without a capture call), EA-003, EA-095.
- **Status:** PARTIALLY TESTED.

## 10. Failed, cancelled and expired payment

1. **Failed at provider:** `decideVerification` yields `fail`; attempt becomes `failed` with `failure_reason`; the order stays `pending_payment` and can be paid again until it expires.
2. **Customer goes back without paying:** the attempt stays `pending`; a second "pay" resumes the same hosted session if it is still open (`pay/start.ts:33-46`).
3. **Session deadline reached:** reconcile cancels the provider session, then reads it; attempt becomes `expired`.
4. **Order expiry:** timer every 5 minutes runs `orders:expire` (`db/commerce/expire-orders.ts`): orders past `expires_at` with no live attempt are locked `SKIP LOCKED` and set `expired` with an audit row. Trigger `orders_forbid_expiry_with_live_attempt` is the backstop.
5. **Read-time truth:** a pending order past its deadline is shown as expired even before the job writes it (`effectiveOrderStatus`).
6. **Customer cancel:** there is no customer-initiated order cancel. BNPL `cancelUrl` only returns to the order page. Staff can cancel a pending order (§16).

```mermaid
stateDiagram-v2
  [*] --> pending: session opened
  pending --> failed: provider says failed
  pending --> expired: deadline passed, session cancelled and read
  pending --> pending: customer returns unpaid (resume same session)
  failed --> [*]: order stays pending_payment until expires_at
  expired --> [*]: order then expired by the 5-minute job
```

- **Tested in:** `apps/web/e2e/payments.spec.ts` (failed, back without paying, stays pending), `db/payments-expiry.integration.test.ts`, `db/commerce-expiry-assessment.integration.test.ts`, `pay/reconcile.integration.test.ts`, `apps/web/e2e/admin-settle.spec.ts` (expired order not payable).
- **Defects:** EA-063. BNPL sessions are invisible to the expiry job (EA-003). Whether the timers are installed on the server is unknown (EA-017).
- **Status:** VERIFIED BY TEST.

## 11. Duplicate, delayed and out-of-order webhooks

| Case                                              | What the code does                                                                                                                                    | Guard                                                                                                     |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Same webhook repeated or in parallel              | Each run re-reads the provider. A concurrent run gets `busy` from the sync lease. A later run hits `replay` in `decideSettlement` and writes nothing. | `payment_attempts.sync_lease_until`, order row lock, `settled_at IS NULL`, `UNIQUE(memberships.order_id)` |
| Webhook says paid, provider says failed           | No activation: the body is never trusted.                                                                                                             | `pay/notify.ts`                                                                                           |
| Webhook for an unknown reference                  | 200, ignored (another system on the same merchant account), then tried as a wallet top-up.                                                            | `webhook.ts:84-90`                                                                                        |
| Webhook after the order expired                   | `order.not_payable`, audit row `payment_rejected`, incident `late_payment_not_payable`; no revival (decision 31).                                     | `decideSettlement`, `orders_guard_update`                                                                 |
| Events out of order (e.g. paid before authorized) | Order is irrelevant: state comes from one provider read per sync. Attempt status only moves forward (`ATTEMPT_TRANSITIONS`).                          | `domain/payments/attempt-state.ts`                                                                        |
| Webhook never arrives                             | Return verification and the 2-minute reconcile settle it.                                                                                             | `pay/reconcile.ts`                                                                                        |
| Same provider payment on two orders               | Second is refused, incident `payment_already_used`.                                                                                                   | `UNIQUE(paid_provider, paid_provider_payment_id)`, `rejectReusedPayment`                                  |
| BNPL duplicate                                    | Replay through `markOrderPaid`; Tamara pre-check ignores the same payment id.                                                                         | `bnpl-settlement.ts:130-156`                                                                              |

```mermaid
sequenceDiagram
  participant P as Provider
  participant W as Webhook handler
  participant DB as PostgreSQL
  P->>W: event (1)
  P->>W: event (2, duplicate)
  W->>DB: claim lease (1) ok
  W->>DB: claim lease (2) busy -> stop
  W->>P: read session (1)
  W->>DB: settle once (order lock)
  P->>W: event (3, late)
  W->>DB: claim lease ok
  W->>P: read session
  W->>DB: decideSettlement = replay, no write
```

- **Tested in:** `pay/notify.integration.test.ts` (3 then 10 parallel notifications, one activation; paid body vs failed provider; unknown reference), `apps/web/e2e/payments.spec.ts` (forged secret rejected, repeated webhook activates once, late payment on expired order), `db/commerce-concurrency.integration.test.ts` (20 concurrent settlements; expiry racing payment 100 times), `web/server/payments/bnpl-runtime-retry.test.ts`.
- **Defects:** EA-106: the receipt check-then-send is not atomic, so a webhook and a return racing can send two receipts (stated in `messaging/order-receipt.ts:32-33`). A duplicated top-up webhook relies on the ledger key only and has no integration test.
- **Status:** VERIFIED BY TEST (order payments); receipt and top-up duplicates not covered.

## 12. Refunds

**There is no refund flow.** Evidence:

1. `refunds` table and trigger `refunds_guard` exist; the model comment says "data model only, no writer" (`schema.prisma:498`).
2. Domain state machine exists and every entry transition is blocked by the open policy `refund_eligibility` (`domain/commerce/lifecycle/refund-state.ts:28-40`, `order-state.ts:32-36`, `open-policies.ts`).
3. No code inserts into `refunds`, moves an order to `partially_refunded`/`refunded`, moves an attempt to `refunded`, writes an `order_refund_credit` ledger entry, or cancels a membership or enrolment.
4. A reversal made in the provider dashboard is detected by the daily settled re-check as incident `provider_reversed`; a captured attempt may become `voided`. The order, membership and digital access are unchanged (`domain/payments/verify.ts:128-140`).

```mermaid
stateDiagram-v2
  [*] --> requested: BLOCKED (refund_eligibility undecided)
  requested --> approved: BLOCKED
  requested --> rejected
  approved --> processing
  processing --> completed
  processing --> failed
  note right of requested: Model only. No code path enters this machine.
```

- **Tested in:** `domain/commerce/lifecycle/refund-state.test.ts` (asserts the block), `pay/reconcile.integration.test.ts` ("later reversal is detected: incident").
- **Defects:** EA-045. Public legal text describes returns (`web/config/site-settings/legal.ts`); the policy itself awaits the owner.
- **Status:** UNTESTED (no flow to test).

## 13. Membership freeze and unfreeze

Two different things carry the word "freeze". Neither extends anything.

### 13.1 Club membership (MastersWay): not implemented, by decision

| Item             | Fact                                                                                                                                                                                                                                                                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What is promised | Plan pages show a freeze allowance of 5 days per paid month (`web/config/club-facts.ts:12`, decisions 50 and 68-6). Terms list 15/30/45/60 days for 3/6/9/12 months, requested from club management before it starts, bonus months excluded (`web/config/site-settings/legal.ts:14-17,44`; marked as needing owner confirmation in that file). |
| What code does   | Nothing. Status `frozen` exists in the enum and the transitions `active -> frozen -> active` exist but are blocked by open policy `freeze_rules` (`domain/commerce/lifecycle/membership-state.ts:37-38`, `open-policies.ts:6`). No code updates a membership row at all.                                                                       |
| Database         | An extension is impossible without a migration: CHECK `memberships_period_length` forces `ends_on = starts_on + (paid_months + bonus_months)` (`migrations/20261125090100_commerce/migration.sql:501`), and trigger `memberships_guard` raises `membership_terms_immutable` if dates change once set (same file, line 715).                    |
| Decision         | Decision 33: "a membership is not extended" is a database invariant. Freeze rules are an undecided owner policy.                                                                                                                                                                                                                               |
| Consequence      | A freeze granted at reception is not recorded in this system. The account page and partner-perk eligibility keep using the original `ends_on` (`web/server/account/lookup.ts:57-61`, `web/server/store/eligibility.ts:36`).                                                                                                                    |
| Code vs decision | Consistent with each other (blocked on purpose), but the public promise has no system support.                                                                                                                                                                                                                                                 |

### 13.2 Yalla Start "freeze subscription" card: the defect (EA-006, P0, open)

What the member sees: a card titled "freeze subscription temporarily" with 7 or 14 days and a reason, and the text that they can come back "without losing a single day" (`web/features/online/account-after-sales.tsx:17,33-34,39-40`). After submitting, the membership card shows "temporarily frozen" (`web/features/online/account.tsx:44-45,103`).

What the code does, step by step:

1. `toggleSubscriptionFreezeAction` (`web/server/online/after-sales-actions.ts:65-96`) validates `days` as exactly 7 or 14 (`:18-27`).
2. It calls `patchEnrollmentMeta` (`web/server/online/profile-writer.ts:9-33`) which re-reads the enrolment, merges `freezeRequest = {days, reasonAr, requestedAtIso, status: "active"}` into the sealed profile JSON, and writes **only** `digital_enrollments.profile` and `profile_revision` (`profile-writer.ts:23-29`).
3. "Resume" sets `freezeRequest.status = "resumed"` in the same JSON (`after-sales-actions.ts:67-77`).
4. Nothing else is read or written.

| Question                      | Answer at `6c75049`                                                                                                                                                                                                                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start date (`granted_at`)     | Unchanged.                                                                                                                                                                                                                                                                              |
| End date (`expires_at`)       | **Unchanged.** It stays `paid_at + access_days x 24h` as written at settlement (`db/commerce/digital.ts:39-45`).                                                                                                                                                                        |
| Remaining days                | Computed from `expires_at` only (`account.tsx:17-20`); it keeps counting down during the "freeze". The frozen label merely hides the number.                                                                                                                                            |
| Access during the freeze      | Not paused. The gate checks `granted_at <= now < expires_at` and order status only (`web/server/online/auth.ts:33-39`, `domain/online/enrollment-state.ts:20-31`).                                                                                                                      |
| End of freeze after 7/14 days | Never happens automatically; `days` is stored and never read by any logic.                                                                                                                                                                                                              |
| Limits (count, total days)    | None. The stored schema even allows up to 30 days (`web/server/online/profile-reader.ts:28,53-58`) while the form allows 7 or 14.                                                                                                                                                       |
| Visibility to staff           | None. The only readers of `freezeRequest` are the member's own account screens.                                                                                                                                                                                                         |
| Audit trail                   | None. No `audit_logs` row.                                                                                                                                                                                                                                                              |
| Could the code extend today?  | No. Trigger `digital_enrollment_integrity` (`protect_digital_enrollment`) raises `Granted dates are immutable` on any change to `expires_at` after grant, and requires `expires_at = paid_at + access_days x 24h` (`migrations/20261211090000_digital_programs/migration.sql:150-160`). |
| What decisions say            | **Nothing.** No decision in `docs/DECISIONS.md` defines a Yalla Start freeze. The feature and its promise were shipped without a recorded rule, against `CLAUDE.md` ("no invented business rules", "no fake feature"). The audit lists it as owner decision 1.                          |
| Tests                         | None. No test file references `freezeRequest` or `toggleSubscriptionFreezeAction`.                                                                                                                                                                                                      |

**Exact defect:** a member who "freezes" for N days loses those N days of paid access while the UI states the opposite. Tables and columns involved: `digital_enrollments.profile` (written), `digital_enrollments.expires_at` and `granted_at` (should change or be compensated, do not), `digital_offers.access_days` (source of the fixed duration).

```mermaid
stateDiagram-v2
  direction LR
  state "As implemented" as impl {
    [*] --> Active
    Active --> ActiveLabelFrozen: freeze (writes profile JSON only)
    ActiveLabelFrozen --> Active: resume (writes profile JSON only)
    Active --> Expired: now >= expires_at
    ActiveLabelFrozen --> Expired: now >= expires_at (clock never paused)
  }
  state "As promised to the member" as promised {
    [*] --> Active2
    Active2 --> Frozen2: freeze(N days)
    Frozen2 --> Active2: resume or N days elapsed, expires_at += frozen time
    Active2 --> Expired2: now >= expires_at
  }
```

- **Status:** UNTESTED. Defect open.

## 14. Renewal

1. **Club:** a renewal is an ordinary new order. If the customer has a live membership at payment time, the new membership is created `scheduled` with no dates and reason `renewal_rule_undecided` (`membership-period.ts`, decision 35). The transition `scheduled -> active` is blocked by open policy `renewal_start` and **no code performs it** (EA-046): money is collected and the membership never becomes active by itself. **Update 2026-12-23 (Decision 143, local only):** an `on_payment` renewal now starts on the payment day (club time), its end is extended by the days left on the previous membership, and the previous one is closed that day (`closed_on`). It stays `scheduled` only when the previous one is frozen or a provider reversal is open. Older stuck renewals count as active at read time (`membershipStanding`) and `memberships:activate-scheduled` gives them a full term from the day it runs. `on_first_visit` still has no activator.
2. **Yalla Start:** the account card links to the offer when 14 or fewer days remain (`account.tsx:15,37,91`). A renewal is a new order and a new enrolment that starts immediately: the two periods overlap, remaining days are lost, and profile, measurements and progress do not carry over; the old session stays bound to the old order (EA-027).
3. No automatic or recurring billing exists.

```mermaid
stateDiagram-v2
  [*] --> scheduled: rule on_first_visit, or previous frozen, or open reversal
  [*] --> active: paid, rule on_payment (closes the current one, carries its days)
  scheduled --> active: legacy stuck renewals, by memberships:activate-scheduled (Decision 143)
  active --> expired: derived at read time when today >= ends_on
```

- **Tested in:** `domain/commerce/lifecycle/membership-period.test.ts`, `membership-state.test.ts` (assert the scheduled outcome and the block), `db/commerce-mark-paid.integration.test.ts`. No test of a completed renewal, because none can complete.
- **Defects:** EA-046, EA-027, EA-037 (renewal hidden on wide screens).
- **Status:** PARTIALLY TESTED.

## 15. Store and partner portal redemption

There is no product store. `/store` lists partner perks for members; `/partner` is the partner's redemption portal.

1. Member (customer session) requests a perk: `claimStorePerkAction` (`web/server/store/actions.ts:108-131`).
2. Eligibility: active club membership, active Yalla Start enrolment, annual plan (`web/server/store/eligibility.ts:26-49`, `domain/partners/perks.ts`).
3. `claimPartnerOffer` (`db/partners/store.ts:125-165`): lock the offer `FOR UPDATE`; return the existing claim for `(offer, customer, period)`; enforce `max_redemptions`; issue a shared code, a unique code (`FOR UPDATE SKIP LOCKED` from `partner_code_pool`) or a QR token (only its digest is stored).
4. Partner signs in with slug + PIN, throttled per slug; session token signed with a key derived from `ADMIN_SECRET_KEY` (decision 133).
5. Partner enters the QR token and the bill amount: `redeemPartnerVoucher` flips `claimed -> redeemed` with a conditional update, single use, scoped to the partner's own offers (`store.ts:168-194`).

```mermaid
sequenceDiagram
  participant M as Member
  participant S as store/actions
  participant DB as PostgreSQL
  participant P as Partner portal
  M->>S: claimStorePerkAction(offer)
  S->>DB: eligibility flags
  S->>DB: lock offer, cap check, insert redemption (claimed)
  S-->>M: code or QR token
  P->>S: sign in (slug + PIN)
  P->>S: verifyPartnerVoucherAction(token, amount)
  S->>DB: UPDATE status = redeemed WHERE status = claimed
  S-->>P: redeemed + recorded bill value
```

- **Tested in:** `db/partners/store.integration.test.ts` (cap under 20 parallel claims, replay, paused offer), `web/server/store/eligibility.integration.test.ts`, `web/server/store/actions.test.ts`, `web/server/partner/actions.test.ts`, `session-token.test.ts`, `throttle.test.ts`, `domain/partners/perks.test.ts`. No browser test for `/store` or `/partner` (EA-036).
- **Defects:** EA-048 remainder (a replayed QR claim returns `qrToken: null`, so a member who lost the token cannot recover it; `store.ts:135`), EA-097 (per-slug PIN throttle lets any visitor lock a partner out), EA-009 remainder (PIN digest is unsalted SHA-256), EA-050 (sample partner data shown when the table is empty), EA-020 remainder (`partner.active` not checked at claim).
- **Status:** PARTIALLY TESTED.

## 16. Admin order management and manual payment

Files: `db/orders-admin/*`, `web/server/admin/actions/sales-*.ts`, `web/server/admin/guard.ts`.

1. Staff sign in with email + password, then TOTP or a recovery code; lockout after 5 wrong passwords; sessions expire on 30 minutes idle and 12 hours absolute (decisions 62, 63).
2. Every action starts with `requireStaff(<permission>)`; queries are scoped by `staff.clubId`.
3. Order list and detail read from the order snapshot; revealing a full mobile number writes an audit row.
4. **Cancel:** only a `pending_payment` order, with a reason; refused by trigger if a live payment attempt exists (`orders_forbid_cancel_with_live_attempt`); audited.
5. **Manual payment** (`db/orders-admin/manual-payment.ts`): two-step form; the payment id is generated when the confirm form is rendered and is the idempotency key; one transaction locks order then customer, checks amount = order total, inserts `manual_payments` (method `bank_transfer` or `paid_at_club`, normalised external reference unique per club), calls the single settlement path, writes the audit row. Any refusal rolls everything back.
6. **Admin wallet credit** (`sales-wallet.ts`): ledger entry and audit row in one transaction, keyed by a request id.

```mermaid
sequenceDiagram
  participant S as Staff
  participant A as admin action
  participant DB as PostgreSQL
  S->>A: settleOrderAction(order, method, reference, amount, paymentId)
  A->>A: requireStaff(permission)
  A->>DB: BEGIN, lock order, lock customer
  A->>DB: insert manual_payments (unique order, unique reference)
  A->>DB: settleInTransaction (paid, membership, fulfilled)
  A->>DB: audit row (staff actor)
  alt any refusal
    A->>DB: ROLLBACK
  else
    A->>DB: COMMIT
  end
```

- **Tested in:** `apps/web/e2e/admin-sales.spec.ts`, `admin-settle.spec.ts`, `admin.spec.ts`, `db/orders-admin-*.integration.test.ts` (7 files), `web/server/admin/actions/sales-actions.test.ts`, `sales-wallet.integration.test.ts`, `domain/staff/*.test.ts`.
- **Defects:** EA-014 remainder (no cumulative cap on admin wallet credit per staff member), EA-042 (sales role can read health data without a separate permission).
- **Status:** VERIFIED BY TEST.

## 17. Abandoned checkout recovery

1. The admin "abandoned" page lists `pending_payment` and `expired` orders.
2. Staff with `orders.read` can send one reminder through the messaging gateway (`sendAbandonedReminderAction`, `web/server/admin/actions/abandoned.ts:42-87`) or reveal a WhatsApp link; both write an audit row.
3. The reminder links to the order page by its public token.
4. A scheduled script exists (`packages/db/prisma/recover-abandoned-orders.ts`, 15 minutes after creation) but is **not wired**: no `package.json` script and no systemd unit (EA-099).
5. A reminder for an `expired` order leads to a page that cannot be paid; the customer must start again.

```mermaid
sequenceDiagram
  participant S as Staff
  participant A as admin/actions/abandoned
  participant M as Messaging webhook
  participant C as Customer
  S->>A: sendAbandonedReminderAction(order)
  A->>M: reminder with order link
  A->>A: audit order.recovery_reminded
  M-->>C: message
  C->>A: opens order page (payable only while pending and not expired)
```

- **Tested in:** none found for the action or the script.
- **Defects:** EA-099; the action requires only `orders.read` although it sends a message to a customer.
- **Status:** UNTESTED.

## 18. Safety gate and survey (Yalla Start)

> **Superseded in part (2026-12-23, Decision 142, local only):** the gate described below is the audited baseline. It now fails closed on every training entry point; see `docs/DECISIONS.md` §142. Nutrition targets now need complete, plausible member answers and the food gate (§145).

Files: `web/features/online/survey-flow.ts`, `web/server/online/survey-actions.ts`, `web/server/online/portal-actions.ts`, `web/features/online/model.ts`, `web/features/online/member.tsx`.

1. Eight stages: start, rhythm, meal-times, favorites, exclude, food-safety, training, finish (`survey-flow.ts:12-21`).
2. Each stage is saved into the sealed profile with optimistic locking on `profile_revision`; the first save requires consent (`survey-actions.ts:51-82`).
3. `applyAnswers` sets `survey_completed_at` when all questions are answered (`portal-actions.ts:30-39`).
4. Food gate: any answer other than "no" to allergy or intolerance, or an unknown avoided food, blocks the meal plan (`model.ts:162-170`).
5. Training gate: `trainingNeedsReview` returns true **only** when `answers.safety === "نعم"` (yes) (`model.ts:172-174`). It is checked before starting or finishing a session (`portal-actions.ts:44`), in set logging (`twin-actions.ts:84,139`) and in the workout screen (`member.tsx:164,258`).

```mermaid
stateDiagram-v2
  [*] --> NoSurvey: access granted
  NoSurvey --> InProgress: first stage + consent
  InProgress --> Completed: applyAnswers
  Completed --> NoSurvey: eraseProfile
  NoSurvey --> TrainingOpen: safety is undefined (not asked yet)
  Completed --> TrainingBlocked: safety = yes
  Completed --> TrainingOpen: safety = no
  Completed --> TrainingOpen: safety = prefer not to answer
  TrainingBlocked --> TrainingOpen: eraseProfile (answer wiped)
```

**Pregnancy gap (EA-004, P0, open):**

| Evidence                                                                                                                                                                                                                 | Location                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| None of the eight survey stages asks about pregnancy or breastfeeding. The only safety question is "is there an injury or specialist instruction affecting your training?" with answers no / yes / prefer not to answer. | `survey-flow.ts:12-21`, `web/i18n/dictionaries/online-ar.ts:123` |
| `femaleStage` (`standard`, `pregnant`, `postpartum_nursing`) exists in the profile but is only set from a `stage` form field at checkout or from the account editor; it defaults to `standard`.                          | `online/checkout-profile.ts:33`, `profile-reader.ts:83`          |
| When set, it changes numbers and adds a caution tag in the camera analyser; it does not change or block sessions.                                                                                                        | `web/features/online/form-scan-parts.tsx:42-43`, EA-004          |

**How the training gate is bypassed (EA-005, P0, open):**

| Bypass                                                                                                  | Evidence                                                                                                |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Answer "prefer not to answer": the gate tests equality with "yes" only.                                 | `model.ts:172-174`                                                                                      |
| Do not fill the survey: `answers.safety` is undefined, the gate is open.                                | `model.ts:172-174`; `activityAction` does not require `survey_completed_at` (`portal-actions.ts:41-44`) |
| Erase the profile after answering "yes": `eraseProfile` sets `profile` to null, which wipes the answer. | `portal-actions.ts:142-161`                                                                             |
| Camera scan and rPPG actions do not call the gate.                                                      | `online/scan-actions.ts` (no reference to `trainingNeedsReview`), EA-005                                |

- **Tested in:** `web/features/online/survey-flow.test.ts`, `web/features/online/model.test.ts` (fixtures use `safety: "لا"`; no test for the other three values), `web/server/online/profile-reader.test.ts`, `profile-writer.test.ts`, `domain/online/profile.test.ts`.
- **Defects:** EA-004, EA-005, EA-028 (health data stored without a consent/retention path after expiry), EA-059 (minors), EA-060 (no specialist path to unblock), EA-022/EA-023 (nutrition targets on default values).
- **Status:** PARTIALLY TESTED (flow mechanics only; the gates' unsafe cases have no tests).

## 19. Receipts and notifications

1. `dispatchOrderReceiptIfNeeded(orderId)` (`web/server/messaging/order-receipt.ts:35-82`): order must be `paid` or `fulfilled`; skip if an `audit_logs` row `order.receipt_sent` exists; send through the messaging webhook; on success write that audit row.
2. Called after Moyasar return verification, after a synced webhook, after BNPL settlement, and after wallet payment. Not called by the reconcile job or by manual payment.
3. A send failure is not recorded, so a later trigger retries; a failure never undoes a settlement (`bnpl-settlement.ts:112-123`, `wallet/actions.ts:201-208`).
4. Other messages: OTP (§1), abandoned reminder (§17), Yalla Start sign-in email (`online/auth-actions.ts`).
5. Reminder time is stored for Yalla Start members but nothing sends it (EA-062).

```mermaid
sequenceDiagram
  participant T as Trigger (return, webhook, BNPL, wallet)
  participant R as order-receipt
  participant DB as PostgreSQL
  participant M as Messaging webhook
  T->>R: dispatchOrderReceiptIfNeeded(order)
  R->>DB: order paid/fulfilled? receipt_sent exists?
  alt already sent or not paid
    R-->>T: no-op
  else
    R->>M: send receipt
    alt delivered
      R->>DB: audit order.receipt_sent
    else failed
      R-->>T: nothing recorded (retried on next trigger)
    end
  end
```

- **Tested in:** `web/server/messaging/order-receipt.test.ts`, `order-receipt.integration.test.ts`, `transport.test.ts`, `web/server/payments/bnpl-runtime-retry.test.ts` (receipt failure keeps settlement).
- **Defects:** EA-106 (duplicate under concurrency), EA-094 remainder (gateway values must be set on the server), a payment settled only by reconcile or by manual payment gets no receipt until the customer revisits the return page, and the receipt text is club-branded for Yalla Start orders (`order-receipt.ts:22-27`).
- **Status:** PARTIALLY TESTED.

## 20. Tracking and purchase event emission

1. At order creation `stampOrderTracking` stores consent, first/last touch, click ids, IP and user agent in `order_tracking` (`web/server/tracking/stamp-order.ts`).
2. Inside the settlement transaction `enqueuePurchaseConversions` inserts one `tracking_outbox` row per enabled server-side platform (GA4, Meta, Snap, TikTok, OpenAI) that has a secret and for which the buyer consented (analytics for GA4, ads for the rest); a partial unique index makes replays no-ops (`db/tracking/enqueue.ts`).
3. A timer every minute dispatches the outbox with `SKIP LOCKED` claims, a claim token and a stable event id (decision 89).
4. The browser-side purchase event is emitted once per order (`tracking_browser_purchases`).
5. Identifiers are purged after 90 days (decision 90).

```mermaid
sequenceDiagram
  participant S as Settlement tx
  participant DB as PostgreSQL
  participant D as Dispatch timer (1 min)
  participant P as Ad platforms
  S->>DB: insert tracking_outbox rows (consent-filtered, ON CONFLICT DO NOTHING)
  D->>DB: claim pending rows (SKIP LOCKED, claim token)
  D->>P: purchase event (stable event id)
  D->>DB: record result by claim token, backoff on failure
```

- **Tested in:** `db/tracking.integration.test.ts`, `db/tracking-outbox.integration.test.ts`, `db/tracking-openai.integration.test.ts`, `db/tracking-retention.integration.test.ts`, `packages/tracking/src/dispatch.integration.test.ts`, `payloads.test.ts`, `web/server/tracking/stamp-order.test.ts`, `browser-share.test.ts`, `apps/web/e2e/tracking-site.spec.ts`.
- **Defects:** none open in the audit for this flow. Events carry no brand dimension other than the product in the order.
- **Status:** VERIFIED BY TEST.

## 21. Payment state machines as implemented

### 21.1 Order

```mermaid
stateDiagram-v2
  [*] --> pending_payment: createOrder
  pending_payment --> paid: payment_verified
  paid --> fulfilled: fulfil (same transaction)
  pending_payment --> expired: expire
  pending_payment --> cancelled: cancel (staff)
  paid --> partially_refunded: BLOCKED
  paid --> refunded: BLOCKED
  fulfilled --> partially_refunded: BLOCKED
  fulfilled --> refunded: BLOCKED
  expired --> [*]
  cancelled --> [*]
```

| Transition                       | Writer                                                    | Guards                                                                                                                                                                                                                                           |
| -------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| create -> `pending_payment`      | `db/commerce/create-order.ts`                             | idempotency key + fingerprint, policy blockers (decision 32), price equals server quote, promotion locks, max pending per customer, CHECKs on totals and VAT                                                                                     |
| `pending_payment` -> `paid`      | `settleInTransaction` only (`mark-order-paid.ts:143-152`) | order row lock; `decideSettlement` (status pending, currency and amount equal total, valid reference); payment not used by another order; conditional UPDATE must touch one row; CHECK `orders_payment_matches`; `paid_*` written once (trigger) |
| `paid` -> `fulfilled`            | `fulfilOrder` (`mark-order-paid.ts:167-189`)              | same transaction; a digital order stays `paid` if the enrolment cannot be granted (legacy order without terms)                                                                                                                                   |
| `pending_payment` -> `expired`   | `expireDueOrders` (5-minute timer)                        | `expires_at <= now`, no live attempt, `SKIP LOCKED`; trigger `orders_forbid_expiry_with_live_attempt`; CHECK `orders_expired_after_deadline`                                                                                                     |
| `pending_payment` -> `cancelled` | `db/orders-admin/cancel-order.ts`                         | staff permission, club scope, reason, trigger `orders_forbid_cancel_with_live_attempt`                                                                                                                                                           |
| any -> refund states             | none                                                      | blocked by `refund_eligibility` (decision 31, 33)                                                                                                                                                                                                |
| terminal states                  | n/a                                                       | `expired`, `cancelled`, `refunded` are final in domain and by trigger `orders_guard_update`; no return to `pending_payment`                                                                                                                      |

Settlement entry points, all ending in `settleInTransaction`: Moyasar sync (`applyProviderSnapshot`), Tabby/Tamara (`settleVerifiedBnpl`), wallet (`payOrderFromWallet`), manual payment (`recordManualPayment`), and the preview-only `settlePreview`.

### 21.2 Payment attempt (Moyasar engine only)

```mermaid
stateDiagram-v2
  [*] --> created: createPaymentAttempt
  created --> pending: open_session
  created --> failed: fail (start failed or interrupted)
  pending --> authorized: authorize
  pending --> captured: capture
  pending --> failed: fail
  pending --> expired: expire
  authorized --> captured: capture
  authorized --> voided: void
  captured --> voided: void (provider reversal)
  captured --> refunded: BLOCKED
  failed --> [*]
  expired --> [*]
  voided --> [*]
```

| Transition                             | Trigger                                               | Guards                                                                                                                             |
| -------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| -> `created`                           | "pay" click                                           | order lock, order payable, enough time before `expires_at` (`payment.window_too_short`), one live attempt per order (reuse)        |
| `created` -> `pending`                 | provider session created                              | session id written once; `UNIQUE(provider, provider_session_id)`                                                                   |
| `created` -> `failed`                  | provider error, or stale `created` found by reconcile | `failure_reason` required by CHECK                                                                                                 |
| `pending` -> `authorized` / `captured` | sync (webhook, return, reconcile)                     | sync lease; provider read with secret key; session belongs to this attempt; payment id unique per provider                         |
| `pending` -> `failed` / `expired`      | sync                                                  | provider state; deadline passed and session cancelled first                                                                        |
| `authorized` / `captured` -> `voided`  | sync or daily re-check                                | provider says voided or reversed; incident `provider_reversed`                                                                     |
| settlement record                      | after `markOrderPaid` returns                         | `settled_at` and `settlement_result` written once (`WHERE settled_at IS NULL`), CHECK `payment_attempts_settlement_complete`       |
| liveness                               | n/a                                                   | live = `created`, `pending`, `authorized`, or `captured` not yet settled (`isLiveAttempt`, SQL function `payment_attempt_is_live`) |

Tabby, Tamara, wallet and manual payments have **no attempt row**; their only state is the order's.

## 22. Mandatory scenarios and automated coverage

Coverage levels: **FULL** (main and failure paths asserted by automated tests), **PARTIAL**, **NONE**. Tests were located, not executed.

| #   | Scenario               | Applicability                                                                                                                                                   | Coverage | Test evidence                                                                                                                                                                                                                             |
| --- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Registration           | APPLICABLE (implicit: the customer row is created by the first order; there is no sign-up form)                                                                 | FULL     | `db/commerce-create-order.integration.test.ts`, `apps/web/e2e/checkout.spec.ts`                                                                                                                                                           |
| 2   | Login / logout         | APPLICABLE (customer OTP, staff password + TOTP, Yalla Start email link)                                                                                        | PARTIAL  | `db/account/otp-session.integration.test.ts`, `web/server/account/actions.test.ts`, `apps/web/e2e/admin.spec.ts`; no test for customer logout, the account page, or the Yalla Start link                                                  |
| 3   | Password recovery      | NOT APPLICABLE for customers (passwordless OTP). Staff reset is an owner CLI (`admin:reset-owner-password`)                                                     | n/a      | staff CLI: `db/staff-cli.integration.test.ts`                                                                                                                                                                                             |
| 4   | Profile update         | APPLICABLE for Yalla Start only (club customers have no editable profile; the name is an order snapshot)                                                        | PARTIAL  | `web/server/online/profile-writer.test.ts`, `profile-reader.test.ts`, `web/features/online/survey-flow.test.ts`; no integration or browser test                                                                                           |
| 5   | Membership purchase    | APPLICABLE                                                                                                                                                      | FULL     | `apps/web/e2e/checkout.spec.ts`, `apps/web/e2e/payments.spec.ts`, `db/commerce-mark-paid.integration.test.ts`                                                                                                                             |
| 6   | Renewal                | APPLICABLE                                                                                                                                                      | PARTIAL  | `domain/commerce/lifecycle/membership-period.test.ts` asserts the `scheduled` outcome only; activation does not exist (EA-046)                                                                                                            |
| 7   | Product purchase       | APPLICABLE as Yalla Start programme and membership add-ons; no physical products                                                                                | PARTIAL  | `db/digital-programs.integration.test.ts`, add-on case in `apps/web/e2e/checkout.spec.ts`; no browser test for `/online`                                                                                                                  |
| 8   | Cart updates           | APPLICABLE (single-item cookie cart)                                                                                                                            | FULL     | `web/server/cart/actions.test.ts`, `codec.test.ts`, `apps/web/e2e/checkout.spec.ts`                                                                                                                                                       |
| 9   | Coupon                 | APPLICABLE                                                                                                                                                      | FULL     | `db/commerce-quote-coupons.integration.test.ts`, `apps/web/e2e/checkout.spec.ts`                                                                                                                                                          |
| 10  | Invalid coupon         | APPLICABLE                                                                                                                                                      | FULL     | `apps/web/e2e/checkout.spec.ts`, `db/commerce-concurrency.integration.test.ts`                                                                                                                                                            |
| 11  | Successful payment     | APPLICABLE                                                                                                                                                      | FULL     | `apps/web/e2e/payments.spec.ts`, `pay/flow.integration.test.ts`, `web/server/wallet/pay-order.integration.test.ts` (fake provider)                                                                                                        |
| 12  | Failed payment         | APPLICABLE                                                                                                                                                      | FULL     | `apps/web/e2e/payments.spec.ts`, `pay/notify.integration.test.ts`                                                                                                                                                                         |
| 13  | Cancelled payment      | APPLICABLE (customer returns unpaid; staff cancel)                                                                                                              | PARTIAL  | `apps/web/e2e/payments.spec.ts` (return without paying), `db/orders-admin-cancel.integration.test.ts`; BNPL cancel URL untested                                                                                                           |
| 14  | Duplicate notification | APPLICABLE                                                                                                                                                      | FULL     | `pay/notify.integration.test.ts`, `apps/web/e2e/payments.spec.ts`, `db/commerce-concurrency.integration.test.ts`                                                                                                                          |
| 15  | Delayed notification   | APPLICABLE                                                                                                                                                      | FULL     | `apps/web/e2e/payments.spec.ts` (late payment on expired order), `db/payments-expiry.integration.test.ts`, `pay/reconcile.integration.test.ts`                                                                                            |
| 16  | Refund                 | APPLICABLE as a business need; **not implemented** (EA-045)                                                                                                     | NONE     | only `domain/commerce/lifecycle/refund-state.test.ts`, which asserts the flow is blocked                                                                                                                                                  |
| 17  | CRM unavailable        | NOT APPLICABLE: no CRM integration in this repository (decision 1). Nearest analogue, the digital delivery worker to external connectors, has no tests (EA-036) | n/a      | none                                                                                                                                                                                                                                      |
| 18  | Notification failure   | APPLICABLE                                                                                                                                                      | PARTIAL  | `web/server/messaging/order-receipt.test.ts`, `transport.test.ts`, `web/server/payments/bnpl-runtime-retry.test.ts`, `web/server/account/actions.test.ts`; concurrency duplicate untested (EA-106)                                        |
| 19  | Inventory concurrency  | NOT APPLICABLE: no inventory. Analogous finite resources are tested                                                                                             | n/a      | coupon limit: `db/commerce-concurrency.integration.test.ts`; partner cap: `db/partners/store.integration.test.ts`                                                                                                                         |
| 20  | Brand attribution      | APPLICABLE                                                                                                                                                      | PARTIAL  | marketing attribution: `web/server/tracking/stamp-order.test.ts`, `db/tracking-outbox.integration.test.ts`, `apps/web/e2e/tracking-site.spec.ts`; no test separates MastersWay from Yalla Start, and the receipt brand defect is untested |
| 21  | Permissions            | APPLICABLE                                                                                                                                                      | FULL     | `domain/staff/permissions.test.ts`, `apps/web/e2e/admin-sales.spec.ts` (editor sees no sales), `apps/web/e2e/admin.spec.ts`, `db/staff-*.integration.test.ts`                                                                             |
| 22  | Admin order management | APPLICABLE                                                                                                                                                      | FULL     | `apps/web/e2e/admin-sales.spec.ts`, `admin-settle.spec.ts`, `db/orders-admin-*.integration.test.ts`                                                                                                                                       |

Totals: 22 scenarios, 19 applicable, 3 not applicable. Of the 19 applicable: 11 FULL, 7 PARTIAL, 1 NONE.

## 23. Not determined

- Whether any workflow passes at this commit: no test, build or server was run for this document.
- Real behaviour of Moyasar, Tabby and Tamara (sandbox or live): Tabby `CLOSED` semantics, Tamara auto-capture, webhook registration in the merchant accounts.
- Server configuration: `PAYMENTS_MODE`, BNPL keys, messaging gateway values, and which systemd timers are installed (EA-017).
- How many members used the Yalla Start freeze card and lost days: requires a read of sealed profiles on production (owner decision, EA-006).
- The intended business rules for freeze (both brands), renewal start, refunds, and cross-brand wallet use: no decision recorded.
