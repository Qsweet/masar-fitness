/** الاشتراك كما تعرضه اللوحة في صفحتي العميل والطلب: حالته الفعلية، ولماذا لم يبدأ أو لم تثبت مدته. */
import {
  membershipStanding,
  plainDateInZone,
  type MembershipHold,
  type MembershipStatus,
  type PlainDate,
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
  /** أيام من الاشتراك السابق أُضيفت إلى هذه المدة. */
  readonly carriedDays: number;
  /** المكتوب وحده: فارغان ما لم يُكتب التفعيل. */
  readonly startsOn: PlainDate | null;
  /** يوم الإغلاق إن حل تجديد محله، ويعود الأصلي إن استُرد ذلك التجديد. */
  readonly endsOn: PlainDate | null;
  /** ساري ولم تُكتب مدته بعد. */
  readonly activationDue: boolean;
  readonly hold: MembershipHold | null;
}

export function toAdminMembership(
  row: MembershipRecordRow & { readonly orderId: string; readonly carriedDays: number },
  all: readonly MembershipRecordRow[],
  timeZone: string,
  now: Date,
): AdminMembershipView {
  const record = toMembershipRecord(row, timeZone);
  const standing = membershipStanding(
    record,
    toMembershipRecords(all, timeZone),
    plainDateInZone(now, timeZone),
  );
  const { status, activationDue, hold } = standing;
  return {
    id: row.id,
    orderId: row.orderId,
    status,
    storedStatus: row.status,
    paidMonths: row.paidMonths,
    bonusMonths: row.bonusMonths,
    carriedDays: row.carriedDays,
    startsOn: record.startsOn,
    endsOn: record.endsOn === null ? null : standing.endsOn,
    activationDue,
    hold,
  };
}
