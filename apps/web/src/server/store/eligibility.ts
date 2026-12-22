import "server-only";
import type { Db } from "@masar/db";
import { DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES } from "@masar/domain";

const ANNUAL_MONTHS_MIN = 12;

export interface MemberEligibilityFlags {
  readonly hasActiveClub: boolean;
  readonly hasActiveAzm: boolean;
  readonly hasAnnualClub: boolean;
}

/**
 * شرط اشتراك يلا ستارت الفعّال في `now`، مطابق لـ`isDigitalEnrollmentActive` في `@masar/domain`
 * ولشرط بوابة البرنامج (`server/online/auth.ts`): مُنح فعلًا، ولم تنتهِ مدته، وطلبه في حالة مدفوعة.
 * الطلب الرقمي ينتقل إلى `fulfilled` لحظة المنح، فالبحث عن `paid` وحدها لا يطابق المفعَّلين،
 * و`expiresAt = null` يعني «لم يُمنح بعد» لا «بلا نهاية».
 */
export function activeDigitalEnrollmentWhere(now: Date) {
  return {
    grantedAt: { lte: now },
    expiresAt: { gt: now },
    order: { status: { in: [...DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES] } },
  };
}

/** أهلية العميل لمزايا المتجر: اشتراك نادٍ فعّال، واشتراك يلا ستارت فعّال، وباقة سنوية. */
export async function loadMemberEligibilityFlags(
  db: Db,
  customerId: string,
  now: Date,
): Promise<MemberEligibilityFlags> {
  const active = activeDigitalEnrollmentWhere(now);
  const [membership, enrollment] = await Promise.all([
    db.membership.findFirst({
      where: { customerId, status: "active", endsOn: { gte: now } },
      select: { paidMonths: true },
    }),
    db.digitalEnrollment.findFirst({
      where: { ...active, order: { ...active.order, customerId } },
      select: { orderId: true },
    }),
  ]);
  return {
    hasActiveClub: membership !== null,
    hasActiveAzm: enrollment !== null,
    hasAnnualClub: membership !== null && membership.paidMonths >= ANNUAL_MONTHS_MIN,
  };
}
