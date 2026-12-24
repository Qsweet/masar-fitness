/** ما يحدث لاشتراكات العميل حين تُغلق حادثة عكس على طلب أحدها (القرار 157)، وما رآه قبل إغلاقها. */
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

/** تجديد مدفوع بعد اشتراك الطلب ومدته لم تُكتب. */
export interface WaitingRenewal {
  /** حان دوره: الإغلاق يبدأ مدته. وإلا ينتظر الاشتراك الذي قبله. */
  readonly startsNow: boolean;
  /** أول يوم قُرئ فيه ساريًا بلا تاريخ مكتوب؛ null إن لم يظهر ساريًا قبل اليوم. */
  readonly shownFrom: PlainDate | null;
}

/**
 * التجديد الذي ينتظر عند حل حادثة على طلب `record`، والمستحق يسبق المنتظر. `stillReversed`: على الطلب حادثة
 * عكس أخرى تبقى مفتوحة، فلا يُرفع حجزه. ما ينتظر أول زيارة أو تحجزه حادثته هو
 * لا أثر لهذا الإغلاق عليه.
 */
export function waitingRenewal(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
  stillReversed = false,
): WaitingRenewal | null {
  const others = all.map((item) =>
    item.id === record.id ? { ...record, reversalOpen: stillReversed } : item,
  );
  const waiting = others
    .filter((item) => item.id !== record.id && item.status === "scheduled" && !item.reversalOpen)
    .map((item) => ({ item, standing: membershipStanding(item, others, today) }));
  const due = waiting.find(({ standing }) => standing.activationDue && standing.hold === null);
  if (due === undefined) {
    const queued = waiting.some(({ item, standing: { hold } }) => {
      return item.startRule === "on_payment" && hold !== null && hold !== "refunded";
    });
    return queued ? { startsNow: false, shownFrom: null } : null;
  }
  // بلا تاريخ مكتوب يتحرك بدؤه المقروء مع اليوم؛ والقراءة كأنه محجوز تعطي يوم حلول دوره الثابت
  const { startsOn } = membershipStanding({ ...due.item, reversalOpen: true }, all, today);
  const earlier = startsOn !== null && comparePlainDates(startsOn, today) < 0;
  return { startsNow: true, shownFrom: earlier ? startsOn : null };
}

/** أغلقه تجديد وما زالت أيامه الباقية فيه: من رجع ماله الآن لا تُسحب أيامه من التجديد. */
export function daysMovedToRenewal(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): boolean {
  const { endsOn, closedOn, replacedById, orderRefunded } = record;
  if (closedOn === null || replacedById === null || endsOn === null || orderRefunded) {
    return false;
  }
  const shownEnd = membershipStanding(record, all, today).endsOn;
  return (
    shownEnd !== null &&
    comparePlainDates(shownEnd, closedOn) === 0 &&
    comparePlainDates(closedOn, endsOn) < 0
  );
}
