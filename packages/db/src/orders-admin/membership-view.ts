/** الاشتراك كما تعرضه اللوحة في صفحتي العميل والطلب: حالته الفعلية، ولماذا لم يبدأ أو لم تثبت مدته. */
import {
  daysMovedToRenewal,
  membershipRefundEffect,
  membershipRelease,
  membershipStanding,
  plainDateInZone,
  waitingRenewal,
  type MembershipHold,
  type MembershipRefundEffect,
  type MembershipRelease,
  type MembershipStatus,
  type PlainDate,
  type WaitingRenewal,
} from "@masar/domain";
import {
  toMembershipRecord,
  toMembershipRecords,
  type MembershipRecordRow,
} from "../commerce/membership-read";

export interface AdminMembershipView {
  readonly id: string;
  readonly orderId: string;
  readonly status: MembershipStatus;
  /** الحالة المكتوبة في القاعدة. المجدول المستحق يُقرأ ساريًا (`status`) وهو ما زال مجدولًا. */
  readonly storedStatus: MembershipStatus;
  readonly paidMonths: number;
  readonly bonusMonths: number;
  /** أيام التذكرة؛ صفر لباقات الأشهر. */
  readonly paidDays: number;
  /** أيام من الاشتراك السابق أُضيفت إلى هذه المدة. */
  readonly carriedDays: number;
  /** المكتوب وحده: فارغان ما لم يُكتب التفعيل. */
  readonly startsOn: PlainDate | null;
  /** يوم الإغلاق إن حل تجديد محله، ويعود الأصلي إن استُرد ذلك التجديد. */
  readonly endsOn: PlainDate | null;
  /** ساري ولم تُكتب مدته بعد. */
  readonly activationDue: boolean;
  readonly hold: MembershipHold | null;
  /** ما يفعله حل حادثة العكس المفتوحة على طلبه؛ null لما لا تحجزه حادثة. */
  readonly release: MembershipRelease | null;
  /** تجديد آخر للعميل ينتظر، وما يفعله به ذلك الإغلاق. */
  readonly renewal: WaitingRenewal | null;
  /** أغلقه تجديد وأيامه الباقية فيه. */
  readonly daysMoved: boolean;
  /** ما يفعله تسجيل استرداد طلبه كاملًا اليوم. */
  readonly refund: MembershipRefundEffect;
}

/** `stillReversed`: على الطلب أكثر من حادثة عكس مفتوحة، فإغلاق واحدة لا يرفع حجزه. */
export function toAdminMembership(
  row: MembershipRecordRow & { readonly orderId: string; readonly carriedDays: number },
  all: readonly MembershipRecordRow[],
  timeZone: string,
  now: Date,
  stillReversed = false,
): AdminMembershipView {
  const record = toMembershipRecord(row, timeZone);
  const records = toMembershipRecords(all, timeZone);
  const today = plainDateInZone(now, timeZone);
  const standing = membershipStanding(record, records, today);
  const { status, activationDue, hold } = standing;
  return {
    id: row.id,
    orderId: row.orderId,
    status,
    storedStatus: row.status,
    paidMonths: row.paidMonths,
    bonusMonths: row.bonusMonths,
    paidDays: row.paidDays,
    carriedDays: row.carriedDays,
    startsOn: record.startsOn,
    endsOn: record.endsOn === null ? null : standing.endsOn,
    activationDue,
    hold,
    release: membershipRelease(record, records, today),
    renewal: waitingRenewal(record, records, today, stillReversed),
    daysMoved: daysMovedToRenewal(record, records, today),
    refund: membershipRefundEffect(record, records, today),
  };
}
