/**
 * ما يفعله تسجيل الاسترداد الكلي باشتراكات العميل (القرار 214). الحق يسقط بالاشتقاق من حالة الطلب
 * (`membershipStanding`) بلا كتابة في الاشتراك، فالأثر هنا فرق القراءة قبل التسجيل وبعده.
 */
import { daysMovedToRenewal } from "./membership-release";
import { membershipStanding, type MembershipRecord } from "./membership-standing";
import type { PlainDate } from "./plain-date";

/**
 * يتوقف الساري والمجمَّد، ولا يبدأ المجدول، ومن انتهى لا يتغير. ومن أغلقه تجديد نقل أيامه إليه: تبقى فيه،
 * ولا قاعدة تسحبها.
 */
export type RefundedMembership = "stops" | "never_starts" | "days_moved" | "already_ended";

export interface MembershipRefundEffect {
  readonly own: RefundedMembership;
  /** نهاية اشتراك سابق أغلقه هذا الطلب ويعود ساريًا بأيامه (حدّ غير مشمول)؛ null إن لم يعد شيء. */
  readonly returnsUntil: PlainDate | null;
  /** للعميل اشتراك آخر مدفوع ينتظر، ومدته تبدأ مع التسجيل. */
  readonly waitingStarts: boolean;
  /** آخر ينتظر وعليه حادثة عكس مفتوحة: يصير مقروءًا ساريًا بلا مدة مكتوبة (القرار 143). */
  readonly heldShowsActive: boolean;
}

function ownEffect(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): RefundedMembership {
  const { status } = membershipStanding(record, all, today);
  if (status === "active" || status === "frozen") {
    return "stops";
  }
  if (status === "scheduled") {
    return "never_starts";
  }
  return daysMovedToRenewal(record, all, today) ? "days_moved" : "already_ended";
}

/** أثر استرداد طلب `record` كاملًا اليوم. `all` كل اشتراكات العميل. */
export function membershipRefundEffect(
  record: MembershipRecord,
  all: readonly MembershipRecord[],
  today: PlainDate,
): MembershipRefundEffect {
  const refunded = { ...record, orderRefunded: true };
  const after = all.map((item) => (item.id === record.id ? refunded : item));
  const others = after
    .filter((item) => item.id !== record.id)
    .map((item) => ({ item, standing: membershipStanding(item, after, today) }));
  const turnedActive = others.filter(
    ({ item, standing }) =>
      standing.status === "active" && membershipStanding(item, all, today).status !== "active",
  );
  const returned = turnedActive.find(({ item }) => item.closedOn !== null);
  return {
    own: ownEffect(record, all, today),
    returnsUntil: returned?.standing.endsOn ?? null,
    waitingStarts: others.some(({ standing }) => standing.activationDue && standing.hold === null),
    heldShowsActive: turnedActive.some(({ standing }) => standing.hold === "reversal"),
  };
}
