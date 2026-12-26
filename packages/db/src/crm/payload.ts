/**
 * ما يُرسل إلى نظام علاقات العملاء لكل حدث (docs/CRM_LINK.md). يُقرأ لحظة الإرسال ولا يُخزَّن. المال بالهللات،
 * والأيام `YYYY-MM-DD`. لا يخرج رمز الطلب العام ولا معرّف دفعة ولا بيانات بطاقة.
 */
import type { Db } from "../client";
import type { CrmQueueRow } from "./queue";

const DATE_LENGTH = 10;
const day = (value: Date | null): string | null =>
  value === null ? null : value.toISOString().slice(0, DATE_LENGTH);

const MS_PER_DAY = 86_400_000;
/** `ends_on` عندنا حدّ غير مشمول، والنظام الآخر يخزّن آخر يوم مشمول. */
const lastDay = (endsOn: Date | null): string | null =>
  endsOn === null ? null : day(new Date(endsOn.getTime() - MS_PER_DAY));

async function leadPayload(db: Db, id: string) {
  const lead = await db.leadRequest.findUnique({ where: { id } });
  if (lead === null) {
    return null;
  }
  return {
    leadId: lead.id,
    kind: lead.kind,
    name: lead.name,
    mobile: lead.mobile,
    goal: lead.trialGoal,
    slot: lead.trialSlot,
    code: lead.trialCode,
    expiresAt: lead.trialExpiresAt?.toISOString() ?? null,
    interest: lead.interest,
    message: lead.message,
    createdAt: lead.createdAt.toISOString(),
  };
}

async function orderPayload(db: Db, id: string) {
  const order = await db.order.findUnique({
    where: { id },
    include: { items: { orderBy: { position: "asc" } }, memberships: true },
  });
  const paidAt = order?.paidAt ?? null;
  if (order === null || paidAt === null) {
    return null;
  }
  const membership = order.memberships[0];
  return {
    orderId: order.id,
    reference: order.reference,
    name: order.customerName,
    mobile: order.customerPhoneE164,
    email: order.customerEmail,
    totalMinor: order.totalMinor,
    currency: order.currency,
    provider: order.paidProvider,
    paidAt: paidAt.toISOString(),
    items: order.items.map((item) => ({
      slug: item.productSlug,
      name: item.nameAr,
      kind: item.kind,
      totalMinor: item.totalMinor,
    })),
    membership:
      membership === undefined
        ? null
        : {
            startsOn: day(membership.startsOn),
            endsOn: lastDay(membership.endsOn),
            paidMonths: membership.paidMonths,
            bonusMonths: membership.bonusMonths,
            // تذكرة يوم أو أسبوع: paidMonths صفر وهذه أيامها. التواريخ هي الحكم (القرار 174)
            paidDays: membership.paidDays,
            carriedDays: membership.carriedDays,
          },
  };
}

export type CrmPayload =
  | NonNullable<Awaited<ReturnType<typeof leadPayload>>>
  | NonNullable<Awaited<ReturnType<typeof orderPayload>>>
  | { readonly orderId: string; readonly reference: string };

/** null: الكيان حُذف أو لم يعد مدفوعًا، فلا شيء يُرسل. */
export async function readCrmPayload(
  db: Db,
  row: Pick<CrmQueueRow, "event" | "entityId">,
): Promise<CrmPayload | null> {
  switch (row.event) {
    case "lead.created":
      return leadPayload(db, row.entityId);
    case "order.paid":
      return orderPayload(db, row.entityId);
    case "order.reversed": {
      const order = await db.order.findUnique({
        where: { id: row.entityId },
        select: { id: true, reference: true },
      });
      return order === null ? null : { orderId: order.id, reference: order.reference };
    }
  }
}
