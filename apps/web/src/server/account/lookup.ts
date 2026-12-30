import { joinMoney, RIYAL_SIGN } from "@/i18n/format";
import "server-only";
import {
  MEMBERSHIP_RECORD_SELECT,
  readClubMember,
  toMembershipRecord,
  toMembershipRecords,
  type MembershipRecordRow,
} from "@masar/db";
import {
  addDays,
  currentMembership,
  daysBetween,
  formatPlainDate,
  maskSaudiMobile,
  membershipStanding,
  membershipStandings,
  parseSaudiMobile,
  plainDateInZone,
  type PlainDate,
} from "@masar/domain";
import type { Locale } from "@/i18n/locales";
import { getDb } from "@/server/db";
import { walletTopupOpen } from "@/server/wallet/topup-open";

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
  /** آخر يوم داخل في الاشتراك: `ends_on` حدّ غير مشمول (القرار 36)، فلا يُعرض للعميل كما هو. */
  readonly lastDay: string;
  readonly daysRemaining: number;
  /** له اشتراك مدفوع لم يبدأ بعد (أول زيارة أو مراجعة أو دور). */
  readonly hasPending: boolean;
}

export interface MemberWalletEntryRow {
  readonly id: string;
  readonly kind: string;
  readonly amount: string;
  readonly balanceAfter: string;
  readonly date: string;
}

export interface MemberWalletSnapshot {
  readonly balanceMinor: number;
  readonly bonusBalanceMinor: number;
  readonly totalFormatted: string;
  readonly bonusFormatted: string;
  readonly entries: readonly MemberWalletEntryRow[];
  readonly topupOpen: boolean;
}

export interface MemberSnapshot {
  readonly customerName: string;
  readonly maskedPhone: string;
  readonly membership: MemberMembershipSnapshot | null;
  /** اشتراك أكده نادارو ولا اشتراك له في الموقع: آخر يوم وما بقي (القرار 219). */
  readonly club: { readonly lastDay: string; readonly daysRemaining: number } | null;
  readonly orders: readonly MemberOrderRow[];
  readonly wallet: MemberWalletSnapshot;
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, "YYYY-MM-DD".length);
}

/** اشتراك واحد يُعرض: اشتراك اليوم، وإلا أحدث اشتراك (منتهٍ أو ملغى). `rows` من الأحدث. */
function shownMembership<T extends MembershipRecordRow>(
  rows: readonly T[],
  timeZone: string,
  today: PlainDate,
) {
  const records = toMembershipRecords(rows, timeZone);
  const current = currentMembership(records, today);
  const row = rows.find((item) => item.id === current?.record.id) ?? rows[0];
  if (row === undefined) {
    return undefined;
  }
  const standing =
    current?.standing ?? membershipStanding(toMembershipRecord(row, timeZone), records, today);
  const hasPending = membershipStandings(records, today).some(
    (entry) => entry.standing.status === "scheduled",
  );
  return { row, standing, hasPending };
}

function formatDay(date: PlainDate | null): string {
  return date === null ? "—" : formatPlainDate(date);
}

function lastIncludedDay(endsOn: PlainDate | null): PlainDate | null {
  return endsOn === null ? null : addDays(endsOn, -1);
}

/** أيام تقويمية بتوقيت النادي حتى نهاية المدة (حدّ غير مشمول). */
function remainingDays(endsOn: PlainDate | null, today: PlainDate): number {
  return endsOn === null ? 0 : Math.max(0, daysBetween(today, endsOn));
}

function formatSarMinor(amountMinor: number, locale: Locale): string {
  const major = amountMinor / HALALA_PER_SAR;
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-SA", {
    maximumFractionDigits: 2,
  }).format(major);
  return joinMoney({ amount: formatted, unit: RIYAL_SIGN }, locale);
}

interface RawWalletAccount {
  readonly balanceMinor: number;
  readonly bonusBalanceMinor: number;
  readonly entries: readonly {
    readonly id: string;
    readonly entryKind: string;
    readonly amountMinor: number;
    readonly bonusAmountMinor: number;
    readonly balanceAfterMinor: number;
    readonly bonusBalanceAfterMinor: number;
    readonly createdAt: Date;
  }[];
}

function buildWalletSnapshot(
  account: RawWalletAccount | null,
  locale: Locale,
): MemberWalletSnapshot {
  const balanceMinor = account?.balanceMinor ?? 0;
  const bonusBalanceMinor = account?.bonusBalanceMinor ?? 0;
  return {
    topupOpen: walletTopupOpen(),
    balanceMinor,
    bonusBalanceMinor,
    totalFormatted: formatSarMinor(balanceMinor + bonusBalanceMinor, locale),
    bonusFormatted: formatSarMinor(bonusBalanceMinor, locale),
    entries: (account?.entries ?? []).map((entry) => ({
      id: entry.id,
      kind: entry.entryKind,
      amount: formatSarMinor(entry.amountMinor + entry.bonusAmountMinor, locale),
      balanceAfter: formatSarMinor(entry.balanceAfterMinor + entry.bonusBalanceAfterMinor, locale),
      date: formatIsoDate(entry.createdAt),
    })),
  };
}

async function clubMembership(customerId: string, now: Date, today: PlainDate) {
  const { until } = await readClubMember(getDb(), customerId, now);
  return until === null
    ? null
    : { lastDay: formatDay(until), daysRemaining: daysBetween(today, until) + 1 };
}

/**
 * يقرأ بيانات المشترك الحقيقية من PostgreSQL (الاسم من آخر طلب، اشتراك اليوم بحالته الفعلية، سجل الطلبات، والمحفظة)
 * مع إخفاء رقم الجوال عبر maskSaudiMobile قبل إرجاعه للواجهة.
 */
export async function loadMemberSnapshot(
  rawPhone: string,
  locale: Locale,
  now: Date = new Date(),
): Promise<MemberSnapshot | null> {
  const parsed = parseSaudiMobile(rawPhone);
  if (!parsed.ok) {
    return null;
  }
  const customer = await getDb().customer.findFirst({
    where: { phoneE164: parsed.value },
    include: {
      club: { select: { timezone: true } },
      memberships: {
        orderBy: { createdAt: "desc" },
        include: { orderItem: true, paidOrder: MEMBERSHIP_RECORD_SELECT.paidOrder },
      },
      orders: { orderBy: { createdAt: "desc" }, take: MAX_ORDERS },
      walletAccount: { include: { entries: { orderBy: { createdAt: "desc" }, take: MAX_ORDERS } } },
    },
  });
  if (customer === null) {
    return null;
  }
  const today = plainDateInZone(now, customer.club.timezone);
  const shown = shownMembership(customer.memberships, customer.club.timezone, today);
  return {
    // من طلب مدفوع وحده: غير المدفوع قد كتبه غريب بجوال غيره
    customerName: customer.orders.find((order) => order.paidAt !== null)?.customerName ?? "",
    maskedPhone: maskSaudiMobile(customer.phoneE164, VISIBLE_PHONE_DIGITS),
    membership:
      shown === undefined
        ? null
        : {
            planName: locale === "ar" ? shown.row.orderItem.nameAr : shown.row.orderItem.nameEn,
            status: shown.standing.status,
            startsOn: formatDay(shown.standing.startsOn),
            lastDay: formatDay(lastIncludedDay(shown.standing.endsOn)),
            daysRemaining: remainingDays(shown.standing.endsOn, today),
            hasPending: shown.hasPending,
          },
    club: await clubMembership(customer.id, now, today),
    orders: customer.orders.map((order) => ({
      reference: order.reference,
      total: formatSarMinor(order.totalMinor, locale),
      status: order.status,
      date: formatIsoDate(order.createdAt),
    })),
    wallet: buildWalletSnapshot(customer.walletAccount, locale),
  };
}
