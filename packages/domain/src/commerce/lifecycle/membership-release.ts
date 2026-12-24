/** ما يحدث لاشتراك مجدول تحجزه حادثة عكس حين تُغلق (القرار 157)، وما رآه العميل قبل إغلاقها. */
import { membershipStanding, type MembershipRecord } from "./membership-standing";
import { addDays, comparePlainDates, type PlainDate } from "./plain-date";

export interface MembershipRelease {
  /** لا مانع غير الحادثة: تبدأ المدة يوم الإغلاق. وإلا ينتظر دوره أو أول زيارة. */
  readonly startsNow: boolean;
  /**
   * الأيام التي قُرئ فيها ساريًا للعميل قبل اليوم وهو محجوز (القرار 143، البند 8)، والطرفان مشمولان.
   * null إن لم يظهر ساريًا قبل اليوم.
   */
  readonly shown: { readonly from: PlainDate; readonly to: PlainDate } | null;
}

function shownPeriod(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): MembershipRelease["shown"] {
  const { startsOn, endsOn, activationDue } = membershipStanding(record, all, today);
  if (!activationDue || startsOn === null || endsOn === null) {
    return null;
  }
  const lastDay = addDays(endsOn, -1);
  const to = comparePlainDates(today, lastDay) < 0 ? today : lastDay;
  return comparePlainDates(startsOn, today) < 0 ? { from: startsOn, to } : null;
}

/** أثر حل حادثة العكس على `record`؛ null لما ليس مجدولًا محجوزًا بها، أو استُرد طلبه كاملًا. */
export function membershipRelease(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): MembershipRelease | null {
  if (record.status !== "scheduled" || !record.reversalOpen || record.orderRefunded) {
    return null;
  }
  const released: MembershipRecord = { ...record, reversalOpen: false };
  const others = all.map((item) => (item.id === record.id ? released : item));
  const after = membershipStanding(released, others, today);
  return {
    startsNow: after.activationDue && after.hold === null,
    shown: shownPeriod(record, all, today),
  };
}
