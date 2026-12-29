import type { OrderDetail } from "@masar/db";
import { incidentHoldsMembership } from "@masar/domain";
import type { AdminDictionary } from "@/i18n/admin";
import { formatDay, formatPlainDay } from "@/i18n/admin/format";
import { fill } from "@/i18n/fill";

type IncidentText = AdminDictionary["sales"]["orders"]["incident"];
type Membership = NonNullable<OrderDetail["membership"]>;
type Effect = keyof IncidentText["membership"];

export type ClosingFacts = Pick<OrderDetail, "membership" | "digital" | "incidents"> & {
  readonly order: Pick<OrderDetail["order"], "effectiveStatus" | "timeZone">;
};

const REVERSED = "provider_reversed";
const ONE_MS = 1;

function membershipEffect(
  { release, status, daysMoved }: Membership,
  openReversals: number,
): Effect {
  if (release === null) {
    if (status === "active" || status === "frozen") {
      return "current";
    }
    return daysMoved ? "moved" : "ended";
  }
  if (openReversals > 1) {
    return "otherIncident";
  }
  return release.startsNow ? "startsNow" : "waits";
}

function membershipLines(membership: Membership, detail: ClosingFacts, text: IncidentText) {
  const open = detail.incidents.filter((i) => i.kind === REVERSED && i.resolvedAt === null);
  const effect = membershipEffect(membership, open.length);
  const lines = [text.membership[effect]];
  const shown = membership.release?.shown ?? null;
  // العميل رأى أيامًا سارية قبل الإغلاق ثم يأخذ مدة كاملة: حقيقة تُقال بتاريخيها، وقاعدتها للمالك (OD-095)
  if (effect === "startsNow" && shown !== null) {
    const period = { from: formatPlainDay(shown.from), to: formatPlainDay(shown.to) };
    lines.push(fill(text.shown, period));
  }
  return [...lines, ...renewalLines(membership.renewal, text)];
}

/** تجديد آخر للعميل: يبدأ بالإغلاق أو ينتظر، ولا يُذكر إن لم يوجد. */
function renewalLines(renewal: Membership["renewal"], { renewal: text }: IncidentText): string[] {
  if (renewal === null) {
    return [];
  }
  const { startsNow, shownFrom } = renewal;
  const lines = [startsNow ? text.startsNow : text.waits];
  return shownFrom === null
    ? lines
    : [...lines, fill(text.shown, { from: formatPlainDay(shownFrom) })];
}

function digitalLine(
  { open, endsAt }: NonNullable<OrderDetail["digital"]>,
  timeZone: string,
  text: IncidentText,
): string {
  if (!open || endsAt === null) {
    return text.digitalClosed;
  }
  // النهاية غير مشمولة: آخر لحظة وصول قبلها
  const lastMoment = new Date(endsAt.getTime() - ONE_MS);
  return fill(text.digitalOpen, { date: formatDay(lastMoment, timeZone) });
}

/** ما يتغير بإغلاق الحادثة لهذا الطلب بعينه، وما لا يتغير، يُكتب للموظف قبل الزر. */
export function incidentEffects(detail: ClosingFacts, text: IncidentText, kind: string): string[] {
  if (!incidentHoldsMembership(kind)) {
    return [text.rightsUnchanged];
  }
  const { membership, digital, order } = detail;
  const effects = [
    ...(membership === null ? [] : membershipLines(membership, detail, text)),
    ...(digital === null ? [] : [digitalLine(digital, order.timeZone, text)]),
  ];
  if (effects.length === 0) {
    effects.push(text.noRights);
  }
  if (order.effectiveStatus === "pending_payment") {
    effects.push(text.unpaid);
  }
  return effects;
}
