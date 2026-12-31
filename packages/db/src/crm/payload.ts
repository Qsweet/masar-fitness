/**
 * ما يُرسل إلى نظام علاقات العملاء لكل حدث (docs/CRM_LINK.md). يُقرأ لحظة الإرسال ولا يُخزَّن. المال بالهللات،
 * والأيام `YYYY-MM-DD`. لا يخرج رمز الطلب العام ولا معرّف دفعة ولا بيانات بطاقة.
 */
import type { Db } from "../client";
import { campaignOf } from "../tracking/campaign";
import { stillUnpaid } from "./abandoned";
import { installmentPayload, installmentSnapshot } from "./installment";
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
    ...attributionPart(lead.attribution),
  };
}

/** ما يُرسل بدل اسم الخدمة الخاصة ومعرّفها (القرار 173): لا يخرج اسم يدل على حالة صحية. */
export const PRIVATE_SERVICE_ITEM = { slug: "private-service", name: "خدمة خاصة" } as const;

/**
 * العقد الموقّع في الموقع (القرار 183)، لطلب فيه توقيع وحده: بقية الأحداث بجسمها السابق حرفيًا. المستقبِل يقرأ ما يعرفه
 * ويتجاهل غيره. لا نص هنا: النص في الموقع ببصمته.
 */
function contractPart(
  contract: { contractVersion: string; signerName: string; signedAt: Date } | null,
) {
  return contract === null
    ? {}
    : {
        contract: {
          version: contract.contractVersion,
          signerName: contract.signerName,
          signedAt: contract.signedAt.toISOString(),
        },
      };
}

/** مصدر الحملة (القراران 206 و208). بلا حملة لا يُضاف الحقل. */
function attributionPart(attribution: unknown) {
  return attribution === null ? {} : { attribution };
}

/** طلب لم يُدفع (القرار 211). null: لم يعد يُتابَع (`stillUnpaid`). */
async function abandonedPayload(db: Db, id: string, now: Date) {
  if (!(await stillUnpaid(db, id, now))) {
    return null;
  }
  const order = await db.order.findUnique({
    where: { id },
    include: {
      items: { orderBy: { position: "asc" }, select: { nameAr: true } },
      tracking: { select: { firstTouch: true, lastTouch: true } },
      _count: { select: { paymentAttempts: true } },
    },
  });
  if (order === null) {
    return null;
  }
  return {
    orderId: order.id,
    reference: order.reference,
    name: order.customerName,
    mobile: order.customerPhoneE164,
    totalMinor: order.totalMinor,
    currency: order.currency,
    items: order.items.map((item) => ({ name: item.nameAr })),
    /** بدأ الدفع ولم يكتمل: قد يحتاج مساعدة لا إقناعًا. */
    paymentTried: order._count.paymentAttempts > 0,
    createdAt: order.createdAt.toISOString(),
    ...attributionPart(
      campaignOf(
        order.tracking && { first: order.tracking.firstTouch, last: order.tracking.lastTouch },
      ),
    ),
  };
}

async function orderPayload(db: Db, id: string, now: Date) {
  const order = await db.order.findUnique({
    where: { id },
    include: {
      items: { orderBy: { position: "asc" } },
      memberships: true,
      serviceEntitlements: { select: { private: true } },
      tracking: { select: { firstTouch: true, lastTouch: true } },
      contract: { select: { contractVersion: true, signerName: true, signedAt: true } },
    },
  });
  const paidAt = order?.paidAt ?? null;
  if (order === null || paidAt === null) {
    return null;
  }
  const membership = order.memberships[0];
  const installments = await installmentSnapshot(db, id, now);
  const isPrivate = order.serviceEntitlements.some((entitlement) => entitlement.private);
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
      slug: isPrivate ? PRIVATE_SERVICE_ITEM.slug : item.productSlug,
      name: isPrivate ? PRIVATE_SERVICE_ITEM.name : item.nameAr,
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
    ...contractPart(order.contract),
    // المقسَّط (القرار 220): `totalMinor` إجمالي الطلب، والمحصَّل هنا
    ...(installments === null ? {} : { installments }),
    // حملة الخدمة الخاصة قد تحمل اسمها (القرار 173)
    ...(isPrivate
      ? {}
      : attributionPart(
          campaignOf(
            order.tracking && { first: order.tracking.firstTouch, last: order.tracking.lastTouch },
          ),
        )),
  };
}

export type CrmPayload =
  | NonNullable<Awaited<ReturnType<typeof leadPayload>>>
  | NonNullable<Awaited<ReturnType<typeof orderPayload>>>
  | NonNullable<Awaited<ReturnType<typeof abandonedPayload>>>
  | NonNullable<Awaited<ReturnType<typeof incidentPayload>>>
  | NonNullable<Awaited<ReturnType<typeof installmentPayload>>>
  | { readonly orderId: string; readonly reference: string };

/** حادثة دفع تنتظر المدير (القرار 213): المرجع والنوع وحدهما، بلا اسم ولا جوال. null: أُغلقت قبل الإرسال. */
async function incidentPayload(db: Db, id: string) {
  const incident = await db.paymentIncident.findUnique({
    where: { id },
    select: {
      kind: true,
      openedAt: true,
      resolvedAt: true,
      order: { select: { id: true, reference: true } },
    },
  });
  if (incident?.resolvedAt !== null) {
    return null;
  }
  const { order, kind, openedAt } = incident;
  return { orderId: order.id, reference: order.reference, kind, openedAt: openedAt.toISOString() };
}

/** null: الكيان حُذف أو تغيّر حاله (لم يعد مدفوعًا، أو اشترى من ترك طلبه)، فلا شيء يُرسل. */
export async function readCrmPayload(
  db: Db,
  row: Pick<CrmQueueRow, "event" | "entityId">,
  now: Date = new Date(),
): Promise<CrmPayload | null> {
  switch (row.event) {
    case "lead.created":
      return leadPayload(db, row.entityId);
    case "order.paid":
      return orderPayload(db, row.entityId, now);
    case "order.abandoned":
      return abandonedPayload(db, row.entityId, now);
    case "order.reversed": {
      const order = await db.order.findUnique({
        where: { id: row.entityId },
        select: { id: true, reference: true },
      });
      return order === null ? null : { orderId: order.id, reference: order.reference };
    }
    case "order.incident":
      return incidentPayload(db, row.entityId);
    case "installment.updated":
      return installmentPayload(db, row.entityId, now);
  }
}
