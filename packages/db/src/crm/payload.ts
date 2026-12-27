/**
 * ما يُرسل إلى نظام علاقات العملاء لكل حدث (docs/CRM_LINK.md). يُقرأ لحظة الإرسال ولا يُخزَّن. المال بالهللات،
 * والأيام `YYYY-MM-DD`. لا يخرج رمز الطلب العام ولا معرّف دفعة ولا بيانات بطاقة.
 */
import { CLICK_ID_PARAMS } from "@masar/domain";
import type { Db } from "../client";
import { decodeTouch } from "../tracking/touch";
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

/** معرّف النقر يدل على منصة الإعلان. المعرّف نفسه لا يخرج. */
const NETWORK_BY_CLICK_ID: Readonly<Record<(typeof CLICK_ID_PARAMS)[number], string>> = {
  gclid: "google",
  gbraid: "google",
  wbraid: "google",
  fbclid: "meta",
  ScCid: "snapchat",
  ttclid: "tiktok",
  twclid: "x",
  oppref: "chatgpt",
};

function touchPart(value: unknown) {
  const touch = decodeTouch(value);
  if (touch === null) {
    return null;
  }
  const { values } = touch;
  const click = CLICK_ID_PARAMS.find((name) => values[name] !== undefined);
  return {
    network: click === undefined ? null : NETWORK_BY_CLICK_ID[click],
    source: values.utm_source ?? null,
    medium: values.utm_medium ?? null,
    campaign: values.utm_campaign ?? null,
    content: values.utm_content ?? null,
    term: values.utm_term ?? null,
    landing: touch.landing ?? null,
  };
}

/** مصدر الحملة (القرار 206): أول لمسة وآخرها كما خُتمتا مع الطلب. بلا حملة لا يُضاف الحقل. */
function attributionPart(tracking: { firstTouch: unknown; lastTouch: unknown } | null) {
  const last = touchPart(tracking?.lastTouch);
  return last === null ? {} : { attribution: { first: touchPart(tracking?.firstTouch), last } };
}

async function orderPayload(db: Db, id: string) {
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
    // حملة الخدمة الخاصة قد تحمل اسمها (القرار 173)
    ...(isPrivate ? {} : attributionPart(order.tracking)),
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
