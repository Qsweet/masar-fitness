import "server-only";
import { activeDigitalEnrollmentWhere, type Db } from "@masar/db";

const ANNUAL_MONTHS_MIN = 12;

export interface MemberEligibilityFlags {
  readonly hasActiveClub: boolean;
  readonly hasActiveAzm: boolean;
  readonly hasAnnualClub: boolean;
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
