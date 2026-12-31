/** قرار بدء الاشتراك عند تسوية طلبه، ومنه ترحيل أيام السابق (القرار 143، قرار المالك 2026-12-23). */
import {
  membershipPeriod,
  type MembershipPeriod,
  type MembershipStartRule,
} from "./membership-period";
import {
  membershipStandings,
  type MembershipRecord,
  type StandingEntry,
} from "./membership-standing";
import { daysBetween, type PlainDate } from "./plain-date";

export interface MembershipStartInput {
  readonly rule: MembershipStartRule;
  /** تاريخ الدفع بتوقيت النادي. */
  readonly paidOn: PlainDate;
  readonly paidMonths: number;
  readonly bonusMonths: number;
  /** أيام التذكرة؛ صفر لباقات الأشهر. */
  readonly paidDays: number;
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
      readonly reason:
        | "awaiting_first_visit"
        | "previous_frozen"
        | "previous_balance_due"
        | "payment_reversal_open"
        | "pass_waits_for_membership";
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
 * والتواريخ لا رجعة فيها. ومن سابقه مقسَّط لم يُسدد كله ينتظر نهايته: لا تنتقل إليه أيام لم تُدفع (القرار 220). والمجدول غير المكتوب من السابق لا يُغلق ولا يُرحَّل: مدته لم تبدأ، وتأتي بعد هذا كاملة.
 *
 * التذكرة (يوم أو أسبوع، القرار 174) لا تُغلق شيئًا ولا تحل محل شيء ولا تحمل أيامًا: إن كان للعميل اشتراك
 * ساري أو مجمَّد يوم دفعها بقيت مجدولة، فتبدأ بأيامها كاملة حين ينتهي (طابور `membershipStanding`).
 */
export function decideMembershipStart(input: MembershipStartInput): MembershipStartDecision {
  const { paidOn, paidMonths, bonusMonths, paidDays } = input;
  // المدة تُفحص قبل أي قرار ولو كان مجدولًا
  membershipPeriod(paidOn, paidMonths, bonusMonths, 0, paidDays);
  if (input.rule === "on_first_visit") {
    return { status: "scheduled", reason: "awaiting_first_visit" };
  }
  const entries = membershipStandings(input.previous, paidOn);
  if (paidDays > 0) {
    return decidePassStart(input, entries);
  }
  if (entries.some(({ standing }) => standing.status === "frozen")) {
    return { status: "scheduled", reason: "previous_frozen" };
  }
  const closes = entries
    .filter(({ record, standing }) => standing.status === "active" && record.endsOn !== null)
    .map(({ record }) => record);
  if (closes.some((record) => record.balanceDue)) {
    return { status: "scheduled", reason: "previous_balance_due" };
  }
  const reversal = input.reversalOpen || closes.some((record) => record.reversalOpen);
  if (closes.length > 0 && reversal) {
    return { status: "scheduled", reason: "payment_reversal_open" };
  }
  const carriedDays = remainingDays(closes, paidOn);
  const period = membershipPeriod(paidOn, paidMonths, bonusMonths, carriedDays);
  return { status: "active", ...period, carriedDays, closes };
}

/** التذكرة تسري يوم دفعها لمن لا اشتراك له يسري أو مجمَّد، وإلا تنتظر دورها بلا مساس بما قبلها. */
function decidePassStart(
  input: MembershipStartInput,
  entries: readonly StandingEntry[],
): MembershipStartDecision {
  const live = entries.some(({ standing }) => ["active", "frozen"].includes(standing.status));
  if (live) {
    return { status: "scheduled", reason: "pass_waits_for_membership" };
  }
  const period = membershipPeriod(input.paidOn, 0, 0, 0, input.paidDays);
  return { status: "active", ...period, carriedDays: 0, closes: [] };
}
