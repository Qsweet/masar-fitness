/**
 * إغلاق حادثة دفع من اللوحة (ENG-078): ماذا وجد الموظف بعد مراجعة المزوّد. الإغلاق لا يحرّك مالًا ولا
 * يغيّر طلبًا. لكن اشتراكًا مجدولًا تحجزه الحادثة يتحرر بإغلاقها، فتبدأ مدته إن حان دورها.
 */
import { DomainError } from "../errors";
import { hasControlCharacters, sanitizeFreeText } from "../free-text";
import { err, ok, type Result } from "../result";
import type { MembershipStatus } from "../commerce/lifecycle/membership-state";
import type { OrderStatus } from "../commerce/lifecycle/order-state";
import type { IncidentKind } from "./incident";

/** قائمة مغلقة: المال وصل فعلًا، أو دُفع بطريقة أخرى، أو رجع إلى العميل. */
export const INCIDENT_OUTCOMES = [
  "payment_confirmed",
  "paid_another_way",
  "money_returned",
] as const;
export type IncidentOutcome = (typeof INCIDENT_OUTCOMES)[number];

export const INCIDENT_NOTE_MIN_LENGTH = 3;
export const INCIDENT_NOTE_MAX_LENGTH = 500;

/** الأنواع الأخرى تحكم زر الدفع على طلب معلّق، ولا نتيجة متفقًا عليها لها بعد. */
const RESOLVABLE_KINDS: readonly IncidentKind[] = ["provider_reversed"];

export function isIncidentOutcome(value: unknown): value is IncidentOutcome {
  return INCIDENT_OUTCOMES.some((outcome) => outcome === value);
}

export function isResolvableIncident(kind: string): boolean {
  return RESOLVABLE_KINDS.some((known) => known === kind);
}

export interface IncidentResolutionFacts {
  readonly kind: string;
  readonly resolved: boolean;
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
 * لماذا لا تُقبل «رجع المال» الآن؟ ما دام على الطلب حق قائم فإغلاقها يمحو العلامة الوحيدة عليه، ولا
 * مسار يسحبه (OD-017): المجدول يأخذ مدة كاملة، والساري والمجمَّد تنتقل أيامهما الباقية إلى التجديد مجانًا،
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

/** هل تُغلق الحادثة بهذه النتيجة؟ */
export function decideIncidentResolution(
  facts: IncidentResolutionFacts,
  outcome: IncidentOutcome,
): Result<"resolve", DomainError> {
  if (facts.resolved) {
    return err(new DomainError("conflict", "incident.already_resolved"));
  }
  if (!isResolvableIncident(facts.kind)) {
    return err(new DomainError("conflict", "incident.kind_not_resolvable"));
  }
  const openRight = outcome === "money_returned" ? openRightReason(facts) : null;
  if (openRight !== null) {
    return err(new DomainError("conflict", openRight));
  }
  return ok("resolve");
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
