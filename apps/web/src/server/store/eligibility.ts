import "server-only";
import { activeDigitalEnrollmentWhere, loadMembershipStandings, type Db } from "@masar/db";

export const ANNUAL_MONTHS_MIN = 12;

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
  const [memberships, enrollment] = await Promise.all([
    loadMembershipStandings(db, customerId, now),
    db.digitalEnrollment.findFirst({
      where: { ...active, order: { ...active.order, customerId } },
      select: { orderId: true },
    }),
  ]);
  // بيانات قديمة قد تحمل ساريين متراكبين: أفضلهما يحكم، لا أسبقهما
  const months = memberships
    .filter(({ standing }) => standing.status === "active")
    .map(({ record }) => record.paidMonths);
  return {
    hasActiveClub: months.length > 0,
    hasActiveAzm: enrollment !== null,
    hasAnnualClub: months.some((paid) => paid >= ANNUAL_MONTHS_MIN),
  };
}
