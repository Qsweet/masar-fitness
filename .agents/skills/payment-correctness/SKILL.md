---
name: payment-correctness
description: "Review checkout, payment and order states, provider webhooks, idempotency, refunds, concurrency, fulfillment, and reconciliation."
---

# Payment correctness

1. Map order, payment attempt, refund, and fulfillment states. For each transition record the trigger, authorized actor, prerequisites, allowed previous states, next state, financial effect, and behavior on retries. Verify the provider's actual distinction between authorization, capture, delayed success, cancellation, and refund where supported.
2. Compute totals on the server from trusted prices and validate ownership. Persist the agreed amount and currency. Represent money in currency-aware minor units or fixed-precision decimals that match the provider and use explicit rounding. Confirm provider references, environment, merchant account where applicable, amount, and currency before applying a successful payment.
3. Establish payment status from a verified server-side provider interaction. For webhooks, follow the provider's signature procedure before handling events. The customer's return page can show pending status or request server verification. Ensure it cannot independently mark an order paid or fulfill it.
4. Protect outbound financial operations with a stable idempotency key for each logical operation and track the operation locally. For a timeout with unknown outcome, look up or reconcile the provider state and retry only as the provider contract permits. Guard both duplicate event delivery and duplicate business effects from different events. Enforce transitions and uniqueness at the database boundary so parallel handlers cannot double-charge, double-refund, or double-fulfill.
5. Persist accepted incoming work durably and keep receipt and effects recoverable after a crash. Keep remote calls outside database transactions where practical. When local state and an external effect cannot be committed together, use the repository's durable processing mechanism with repeatable effects and recovery. Handle out-of-order events using allowed transitions and provider verification.
6. Reconcile local records with provider records. Define how pending operations, differences, and partial or repeated refunds are resolved and tracked. Confirm that cumulative refunds cannot exceed eligible captured funds. Correlate records using safe identifiers and surface discrepancies for review.
7. Specify sandbox cases for a normal payment, client cancellation, a tampered amount, wrong currency, invalid signature, duplicate and out-of-order events, parallel processing, timeout after provider acceptance, failure between persistence and fulfillment, and partial and duplicate refunds where available. Record any provider behavior that could only be simulated.
