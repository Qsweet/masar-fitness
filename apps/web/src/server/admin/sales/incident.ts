import "server-only";
import { resolvePaymentIncident, staffActor, type ResolvedIncident } from "@masar/db";
import { DomainError, err, isIncidentOutcome, parseIncidentNote, type Result } from "@masar/domain";
import { getDb } from "../../db";
import type { StaffContext } from "../session";

export interface IncidentRequest {
  readonly orderId: string;
  readonly incidentId: string;
  readonly outcome: string;
  readonly note: string;
}

/** إغلاق حادثة دفع باسم الموظف. النتيجة رمز من القائمة، والملاحظة إلزامية؛ يُفحصان قبل أي قراءة. */
export async function resolveIncident(
  context: StaffContext,
  { orderId, incidentId, outcome, note }: IncidentRequest,
  now: Date,
): Promise<Result<ResolvedIncident, DomainError>> {
  if (!isIncidentOutcome(outcome)) {
    return err(new DomainError("validation", "incident.outcome_invalid", { field: "outcome" }));
  }
  const parsed = parseIncidentNote(note);
  if (!parsed.ok) {
    return parsed;
  }
  return resolvePaymentIncident(getDb(), {
    orderId,
    incidentId,
    clubId: context.staff.clubId,
    outcome,
    note: parsed.value,
    actor: staffActor(context.staff.id),
    now,
  });
}
