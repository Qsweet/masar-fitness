/** قرار بدء الاشتراك عند تسوية طلبه، ومنه ترحيل أيام السابق (القرار 143، قرار المالك 2026-12-23). */
import {
  membershipPeriod,
  type MembershipPeriod,
  type MembershipStartRule,
} from "./membership-period";
import { membershipStandings, type MembershipRecord } from "./membership-standing";
import { daysBetween, type PlainDate } from "./plain-date";

export interface MembershipStartInput {
  readonly rule: MembershipStartRule;
  /** تاريخ الدفع بتوقيت النادي. */
  readonly paidOn: PlainDate;
  readonly paidMonths: number;
  readonly bonusMonths: number;
  /** اشتراكات العميل الأخرى كلها، أيًّا كانت حالتها. */
  readonly previous: readonly MembershipRecord[];
  /** على الطلب نفسه حادثة `provider_reversed` لم تُحل. */
  readonly reversalOpen: boolean;
}

export type MembershipStartDecision =
  | ({
      readonly status: "active";
      readonly carriedDays: number;
      /** السابق الساري الذي يُغلق يوم الدفع لأن هذا حل محله. */
      readonly closes: readonly MembershipRecord[];
    } & MembershipPeriod)
  | {
      readonly status: "scheduled";
      readonly reason: "awaiting_first_visit" | "previous_frozen" | "payment_reversal_open";
    };

/** الأيام الباقية من الساري، يوم الدفع منها، حتى `endsOn` غير المشمول؛ والأبعد إن تراكبت بيانات قديمة. */
function remainingDays(current: readonly MembershipRecord[], paidOn: PlainDate): number {
  const days = current.map(({ endsOn }) => (endsOn === null ? 0 : daysBetween(paidOn, endsOn)));
  return Math.max(0, ...days);
}

/**
 * التجديد يبدأ يوم الدفع، ويُضاف إلى نهايته ما بقي من السابق، ويُغلق السابق في اليوم نفسه: لا تراكب ولا
 * يوم ضائع. الأيام أيام على الباقة الجديدة ولو اختلفت عن القديمة.
 *
 * يبقى مجدولًا، ليراجعه موظف: من سابقه مجمَّد، ومن على ماله أو مال سابقه حادثة عكس مفتوحة، لأن الإغلاق
 * والتواريخ لا رجعة فيها. والمجدول غير المكتوب من السابق لا يُغلق ولا يُرحَّل: مدته لم تبدأ، وتأتي بعد هذا كاملة.
 */
export function decideMembershipStart(input: MembershipStartInput): MembershipStartDecision {
  const { paidOn, paidMonths, bonusMonths } = input;
  // الأشهر تُفحص قبل أي قرار ولو كان مجدولًا
  membershipPeriod(paidOn, paidMonths, bonusMonths);
  if (input.rule === "on_first_visit") {
    return { status: "scheduled", reason: "awaiting_first_visit" };
  }
  const entries = membershipStandings(input.previous, paidOn);
  if (entries.some(({ standing }) => standing.status === "frozen")) {
    return { status: "scheduled", reason: "previous_frozen" };
  }
  const closes = entries
    .filter(({ record, standing }) => standing.status === "active" && record.endsOn !== null)
    .map(({ record }) => record);
  const reversal = input.reversalOpen || closes.some((record) => record.reversalOpen);
  if (closes.length > 0 && reversal) {
    return { status: "scheduled", reason: "payment_reversal_open" };
  }
  const carriedDays = remainingDays(closes, paidOn);
  const period = membershipPeriod(paidOn, paidMonths, bonusMonths, carriedDays);
  return { status: "active", ...period, carriedDays, closes };
}
