/** طلب مدفوع عليه حادثة عكس (ENG-078): ما يشترك فيه اختبارا الإغلاق وأثره. */
import { randomUUID } from "node:crypto";
import type { IncidentKind, IncidentOutcome } from "@masar/domain";
import type { Db } from "../client";
import { createOrder } from "../commerce/create-order";
import { markOrderPaid } from "../commerce/mark-order-paid";
import type { ResolveIncidentInput } from "../orders-admin/resolve-incident";
import { staffActor } from "../staff/audit";
import type { TestProduct } from "./commerce-fixtures";
import { orderInput, testBuyer, testPhone, unwrap } from "./commerce-orders";
import { legacyRenewal } from "./legacy-renewal";
import { insertRawAttempt } from "./payments-fixtures";

const ATTEMPT_MS = 1_200_000;

export const INCIDENT_TIMES = {
  firstPaid: new Date("2026-06-15T21:30:00Z"),
  renewed: new Date("2026-07-06T09:00:00Z"),
  /** بعد نهاية الأول (16 يوليو) بأيام: دور التجديد العالق حان. */
  later: new Date("2026-07-20T09:00:00Z"),
} as const;
export const INCIDENT_NOTE = "راجعت لوحة المزوّد: المبلغ محصّل";

interface World {
  readonly db: Db;
  readonly clubId: string;
  readonly plan: TestProduct;
  readonly priceMinor: number;
  readonly staffId: string;
}

export interface IncidentTarget {
  readonly orderId: string;
  readonly incidentId: string;
}

export function incidentFixtures({ db, clubId, plan, priceMinor, staffId }: World) {
  async function pending(now: Date) {
    const input = orderInput(plan.slug, priceMinor, { now, buyer: testBuyer(testPhone(1)) });
    const { orderId } = unwrap(await createOrder(db, input));
    const { expiresAt } = await db.order.findUniqueOrThrow({ where: { id: orderId } });
    return { orderId, expiresAt };
  }

  function attempt(orderId: string, now: Date) {
    const deadlineAt = new Date(now.getTime() + ATTEMPT_MS);
    const times = { createdAt: now, updatedAt: now, deadlineAt };
    return insertRawAttempt(db, {
      clubId,
      orderId,
      amountMinor: priceMinor,
      ...times,
    });
  }

  async function buy(now: Date) {
    const { orderId } = await pending(now);
    const { id: attemptId } = await attempt(orderId, now);
    const payment = {
      provider: "test_pay",
      providerPaymentId: randomUUID(),
      amountMinor: priceMinor,
      currency: "SAR",
    };
    const paid = unwrap(await markOrderPaid(db, { orderId, payment, actor: "provider", now }));
    return { orderId, membershipId: paid.membershipId ?? "", attemptId };
  }

  async function open(
    orderId: string,
    kind: IncidentKind = "provider_reversed",
    attemptId: string | null = null,
  ): Promise<string> {
    const openedAt = INCIDENT_TIMES.renewed;
    const row = await db.paymentIncident.create({
      data: { clubId, orderId, attemptId, kind, data: {}, openedAt },
    });
    return row.id;
  }

  /** تجديد مدفوع عالق مجدولًا، وعليه حادثة: لا يفعّله العامل ما دامت مفتوحة. */
  async function heldRenewal() {
    await buy(INCIDENT_TIMES.firstPaid);
    const renewal = await legacyRenewal(db, () => buy(INCIDENT_TIMES.renewed));
    return { ...renewal, incidentId: await open(renewal.orderId) };
  }

  function input(
    { orderId, incidentId }: IncidentTarget,
    outcome: IncidentOutcome = "payment_confirmed",
    now: Date = INCIDENT_TIMES.later,
  ): ResolveIncidentInput {
    const actor = staffActor(staffId);
    return { orderId, incidentId, clubId, outcome, note: INCIDENT_NOTE, actor, now };
  }

  return { buy, pending, attempt, open, heldRenewal, input };
}
