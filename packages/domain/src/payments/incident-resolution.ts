/**
 * إغلاق حادثة دفع من اللوحة (ENG-078): ماذا وجد الموظف بعد مراجعة المزوّد. الإغلاق تسجيل لا فعل: لا
 * يُرجع مالًا ولا يغيّر طلبًا ولا اشتراكًا. لكن اشتراكًا مجدولًا تحجزه الحادثة يتحرر بإغلاقها.
 */
import { DomainError } from "../errors";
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
  /** الحالة المكتوبة لاشتراك الطلب، أو null لطلب بلا اشتراك. */
  readonly membershipStatus: MembershipStatus | null;
}

/** هل يحرر الإغلاق مدة لم تُكتب بعد؟ المسترد كاملًا لا حق له، فلا يتحرر له شيء. */
export function closingReleasesMembership(
  facts: Pick<IncidentResolutionFacts, "orderStatus" | "membershipStatus">,
): boolean {
  return facts.membershipStatus === "scheduled" && facts.orderStatus !== "refunded";
}

/**
 * هل تُغلق الحادثة بهذه النتيجة؟ «رجع المال» مرفوضة ما دام للطلب اشتراك مجدول: الإغلاق يحرره فيُفعَّل
 * بمدة كاملة لمن رجع ماله، ولا مسار يسحبه (OD-017).
 */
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
  if (outcome === "money_returned" && closingReleasesMembership(facts)) {
    return err(new DomainError("conflict", "incident.would_start_membership"));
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

/** الملاحظة إلزامية: ماذا رأى الموظف عند المزوّد ومتى. */
export function parseIncidentNote(raw: string): Result<string, DomainError> {
  const note = raw.trim();
  if (note.length < INCIDENT_NOTE_MIN_LENGTH) {
    return err(new DomainError("validation", "incident.note_required", { field: "note" }));
  }
  if (note.length > INCIDENT_NOTE_MAX_LENGTH) {
    return err(new DomainError("validation", "incident.note_too_long", { field: "note" }));
  }
  return ok(note);
}
