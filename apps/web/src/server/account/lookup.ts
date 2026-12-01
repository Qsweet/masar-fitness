import "server-only";
import { maskSaudiMobile, parseSaudiMobile } from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { getDb } from "@/server/db";

const MS_PER_DAY = 86_400_000;
const HALALA_PER_SAR = 100;
const VISIBLE_PHONE_DIGITS = 4;
const MAX_ORDERS = 5;

export interface MemberOrderRow {
  readonly reference: string;
  readonly total: string;
  readonly status: string;
  readonly date: string;
}

export interface MemberMembershipSnapshot {
  readonly planName: string;
  readonly status: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly daysRemaining: number;
}

export interface MemberSnapshot {
  readonly customerName: string;
  readonly maskedPhone: string;
  readonly membership: MemberMembershipSnapshot | null;
  readonly orders: readonly MemberOrderRow[];
}

function formatIsoDate(date: Date | null): string {
  if (date === null) {
    return "—";
  }
  return date.toISOString().slice(0, "YYYY-MM-DD".length);
}

function remainingDays(endsOn: Date | null, now: Date): number {
  if (endsOn === null) {
    return 0;
  }
  const diff = Math.ceil((endsOn.getTime() - now.getTime()) / MS_PER_DAY);
  return Math.max(0, diff);
}

function formatSarMinor(amountMinor: number, locale: Locale): string {
  const major = amountMinor / HALALA_PER_SAR;
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-SA", {
    maximumFractionDigits: 2,
  }).format(major);
  return `${formatted} ${locale === "ar" ? "ر.س" : "SAR"}`;
}

/**
 * يقرأ بيانات المشترك الحقيقية من PostgreSQL (الاسم من آخر طلب، العضوية النشطة، وسجل الطلبات)
 * مع إخفاء رقم الجوال عبر maskSaudiMobile قبل إرجاعه للواجهة.
 */
export async function loadMemberSnapshot(
  rawPhone: string,
  locale: Locale,
): Promise<MemberSnapshot | null> {
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok) {
    return null;
  }
  const customer = await getDb().customer.findFirst({
    where: { phoneE164: parsed.value },
    include: {
      memberships: { orderBy: { createdAt: "desc" }, take: 1, include: { orderItem: true } },
      orders: { orderBy: { createdAt: "desc" }, take: MAX_ORDERS },
    },
  });
  if (customer === null) {
    return null;
  }
  const now = new Date();
  const latestOrder = customer.orders[0];
  const latestMembership = customer.memberships[0];
  const planName =
    latestMembership === undefined
      ? ""
      : locale === "ar"
        ? latestMembership.orderItem.nameAr
        : latestMembership.orderItem.nameEn;

  return {
    customerName: latestOrder?.customerName ?? "",
    maskedPhone: maskSaudiMobile(customer.phoneE164, VISIBLE_PHONE_DIGITS),
    membership:
      latestMembership === undefined
        ? null
        : {
            planName,
            status: latestMembership.status,
            startsOn: formatIsoDate(latestMembership.startsOn),
            endsOn: formatIsoDate(latestMembership.endsOn),
            daysRemaining: remainingDays(latestMembership.endsOn, now),
          },
    orders: customer.orders.map((order) => ({
      reference: order.reference,
      total: formatSarMinor(order.totalMinor, locale),
      status: order.status,
      date: formatIsoDate(order.createdAt),
    })),
  };
}
