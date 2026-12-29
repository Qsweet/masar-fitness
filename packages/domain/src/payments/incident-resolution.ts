/**
 * إغلاق حادثة دفع من اللوحة (ENG-078): ماذا وجد الموظف بعد مراجعة المزوّد. الإغلاق لا يحرّك مالًا ولا
 * يغيّر طلبًا. لكن اشتراكًا مجدولًا تحجزه الحادثة يتحرر بإغلاقها، فتبدأ مدته إن حان دورها.
 */
import { DomainError } from "../errors";
import { hasControlCharacters, sanitizeFreeText } from "../free-text";
import { err, ok, type Result } from "../result";
import type { MembershipStatus } from "../commerce/lifecycle/membership-state";
import type { OrderStatus } from "../commerce/lifecycle/order-state";
import { INCIDENT_KINDS, type IncidentKind } from "./incident";

/** قائمة مغلقة: المال وصل فعلًا، أو دُفع بطريقة أخرى، أو رجع إلى العميل، أو لم يُحصَّل أصلًا. */
export const INCIDENT_OUTCOMES = [
  "payment_confirmed",
  "paid_another_way",
  "money_returned",
  "no_payment",
] as const;
export type IncidentOutcome = (typeof INCIDENT_OUTCOMES)[number];

export const INCIDENT_NOTE_MIN_LENGTH = 3;
export const INCIDENT_NOTE_MAX_LENGTH = 500;

const REVERSED: IncidentKind = "provider_reversed";

/** حوادث دفعة الطلب نفسها، لا دفعة زائدة أو غريبة عنه: رجوع مالها يعني حقًا قائمًا بلا مقابل. */
const OWN_PAYMENT_KINDS: readonly string[] = [
  REVERSED,
  "coupon_applied_by_provider",
  "stuck_pending",
  "capture_blocked",
  "capture_failed",
] satisfies readonly IncidentKind[];

const COLLECTED: readonly IncidentOutcome[] = [
  "payment_confirmed",
  "paid_another_way",
  "money_returned",
];

/**
 * النتائج الممكنة لكل نوع. الدفعة الثانية على طلب مدفوع زائدة قطعًا، فلا تُغلق إلا برجوعها. و«لم يُحصَّل شيء»
 * لما لا يُثبت وصول مال فقط: بقية الأنواع قد تُفتح على دفعة محصّلة، وإغلاقها به يخفي مال عميل.
 */
const OUTCOMES_BY_KIND: Readonly<Record<IncidentKind, readonly IncidentOutcome[]>> = {
  late_payment_not_payable: COLLECTED,
  amount_mismatch: COLLECTED,
  currency_mismatch: COLLECTED,
  order_already_paid: ["money_returned"],
  payment_already_used: COLLECTED,
  coupon_applied_by_provider: COLLECTED,
  unknown_reference: INCIDENT_OUTCOMES,
  provider_reversed: COLLECTED,
  stuck_pending: INCIDENT_OUTCOMES,
  capture_blocked: INCIDENT_OUTCOMES,
  capture_failed: INCIDENT_OUTCOMES,
};

function isIncidentKind(kind: string): kind is IncidentKind {
  return INCIDENT_KINDS.some((known) => known === kind);
}

const PAID_STATUSES: readonly OrderStatus[] = [
  "paid",
  "fulfilled",
  "partially_refunded",
  "refunded",
];

export function isIncidentOutcome(value: unknown): value is IncidentOutcome {
  return INCIDENT_OUTCOMES.some((outcome) => outcome === value);
}

/** إغلاق حادثة العكس وحدها يحرر اشتراكًا محجوزًا؛ غيرها لا يمس مدة. */
export function incidentHoldsMembership(kind: string): boolean {
  return kind === REVERSED;
}

/** النتائج المعروضة لهذا النوع. */
export function incidentOutcomesFor(kind: string): readonly IncidentOutcome[] {
  return isIncidentKind(kind) ? OUTCOMES_BY_KIND[kind] : [];
}

/**
 * هل يمكن إغلاقها الآن؟ `orderStatus` الحالة **المكتوبة** لا المعروضة: طلب بلغ مهلته وله محاولة حيّة يبقى
 * معلّقًا وقد يُسوّى بعد أيام (`expireDueOrders`)، فإغلاق حادثته يُخفي دفعة قد تصل. والمعلّق داخل مهلته يعيد له
 * الإغلاق زر الدفع. العكس مستثنى: إغلاقه على طلب معلّق قائم من قبل بتنبيهه (القرار 158).
 */
export function incidentClosingProblem(kind: string, orderStatus: OrderStatus): string | null {
  if (!isIncidentKind(kind)) {
    return "incident.kind_not_resolvable";
  }
  return kind !== REVERSED && orderStatus === "pending_payment"
    ? "incident.order_not_settled"
    : null;
}

export interface IncidentResolutionFacts {
  readonly kind: string;
  readonly resolved: boolean;
  /** المكتوبة في القاعدة (`incidentClosingProblem`). */
  readonly orderStatus: OrderStatus;
  /** اشتراك النادي: المكتوب في القاعدة، والفعلي اليوم (`membershipStanding`). null لطلب بلا اشتراك. */
  readonly membership: {
    readonly stored: MembershipStatus;
    readonly current: MembershipStatus;
  } | null;
  /** وصول يلا ستارت على هذا الطلب مفتوح الآن (`isDigitalEnrollmentActive`). */
  readonly digitalAccessOpen: boolean;
  /** حق خدمة سارٍ على هذا الطلب لم يبلغ نهايته (`isEntitlementOpen`)، القرار 173. */
  readonly serviceEntitlementOpen: boolean;
}

/**
 * لماذا لا تُقبل «رجع المال» الآن؟ ما دام على الطلب حق قائم فإغلاقها يمحو العلامة الوحيدة عليه. يسحبه
 * تسجيل الاسترداد الكلي أولًا (القرار 214)، وإلا فالمجدول يأخذ مدة كاملة، والساري والمجمَّد تنتقل أيامهما الباقية إلى التجديد مجانًا،
 * ووصول يلا ستارت يبقى حتى نهايته، وحق الخدمة يبقى يُحجز عليه حتى يُغلق.
 */
function openRightReason(facts: IncidentResolutionFacts): string | null {
  const { membership, orderStatus, digitalAccessOpen } = facts;
  if (facts.serviceEntitlementOpen) {
    return "incident.service_entitlement_open";
  }
  if (membership?.stored === "scheduled" && orderStatus !== "refunded") {
    return "incident.would_start_membership";
  }
  if (membership?.current === "active" || membership?.current === "frozen") {
    return "incident.membership_still_open";
  }
  return digitalAccessOpen ? "incident.digital_access_open" : null;
}

/** لماذا لا تصدق هذه النتيجة على هذا الطلب؟ null إن صدقت. */
function outcomeProblem(facts: IncidentResolutionFacts, outcome: IncidentOutcome): string | null {
  const { kind } = facts;
  const paid = PAID_STATUSES.includes(facts.orderStatus);
  const own = OWN_PAYMENT_KINDS.includes(kind);
  switch (outcome) {
    case "money_returned":
      return own ? openRightReason(facts) : null;
    case "payment_confirmed":
      // مال عند المزوّد وطلب غير مدفوع: العميل دفع ولم يأخذ شيئًا، فلا تُطوى العلامة عليه
      return kind === REVERSED || paid ? null : "incident.order_not_paid";
    case "no_payment":
      return own && paid ? "incident.order_is_paid" : null;
    case "paid_another_way":
      return null;
  }
}

/** هل تُغلق الحادثة بهذه النتيجة؟ */
export function decideIncidentResolution(
  facts: IncidentResolutionFacts,
  outcome: IncidentOutcome,
): Result<"resolve", DomainError> {
  if (facts.resolved) {
    return err(new DomainError("conflict", "incident.already_resolved"));
  }
  const offered = incidentOutcomesFor(facts.kind).includes(outcome);
  const problem =
    incidentClosingProblem(facts.kind, facts.orderStatus) ??
    (offered ? outcomeProblem(facts, outcome) : "incident.outcome_invalid");
  return problem === null ? ok("resolve") : err(new DomainError("conflict", problem));
}

export interface IncidentResolution {
  readonly outcome: IncidentOutcome;
  readonly note: string;
}

const SEPARATOR = ": ";

/** ما يُحفظ في `payment_incidents.resolution`: رمز النتيجة ثم الملاحظة. */
export function formatIncidentResolution({ outcome, note }: IncidentResolution): string {
  return `${outcome}${SEPARATOR}${note}`;
}

/** يقرأ المحفوظ؛ undefined لنص لم تكتبه اللوحة. */
export function parseIncidentResolution(text: string): IncidentResolution | undefined {
  const at = text.indexOf(SEPARATOR);
  const outcome = at === -1 ? "" : text.slice(0, at);
  return isIncidentOutcome(outcome)
    ? { outcome, note: text.slice(at + SEPARATOR.length) }
    : undefined;
}

/** الملاحظة إلزامية: ماذا رأى الموظف عند المزوّد ومتى. PostgreSQL يرفض NUL، فيُرد هنا بسببه. */
export function parseIncidentNote(raw: string): Result<string, DomainError> {
  if (hasControlCharacters(raw)) {
    return err(new DomainError("validation", "incident.note_control_chars", { field: "note" }));
  }
  const note = sanitizeFreeText(raw);
  if (note.length < INCIDENT_NOTE_MIN_LENGTH) {
    return err(new DomainError("validation", "incident.note_required", { field: "note" }));
  }
  if (note.length > INCIDENT_NOTE_MAX_LENGTH) {
    return err(new DomainError("validation", "incident.note_too_long", { field: "note" }));
  }
  return ok(note);
}
