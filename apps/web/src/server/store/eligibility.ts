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
      where: {
        AND: [
          active,
          // التجديد قد يُدفع بجوال آخر للمشترك نفسه
          {
            OR: [
              { order: { customerId } },
              {
                renewals: {
                  some: { linkedAt: { not: null }, enrollment: { order: { customerId } } },
                },
              },
            ],
          },
        ],
      },
      select: { orderId: true },
    }),
  ]);
  // بيانات قديمة قد تحمل ساريين متراكبين: أفضلهما يحكم، لا أسبقهما. وتذكرة اليوم أو الأسبوع ليست عضوية
  // (القرار 174): من لا أشهر مدفوعة له لا يأخذ مزايا الأعضاء عند الشركاء
  const months = memberships
    .filter(({ record, standing }) => standing.status === "active" && record.paidMonths > 0)
    .map(({ record }) => record.paidMonths);
  return {
    hasActiveClub: months.length > 0,
    hasActiveAzm: enrollment !== null,
    hasAnnualClub: months.some((paid) => paid >= ANNUAL_MONTHS_MIN),
  };
}
