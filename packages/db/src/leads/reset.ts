/**
 * إلغاء تذكرة تجربة من اللوحة (القرار 162): يحذف صف الطلب فيستطيع الجوال نفسه طلب تذكرة جديدة. سطر
 * التدقيق يُكتب في معاملة الحذف نفسها: بلا سطر لا حذف. السطر يحمل معرّف الطلب ونوعه ووقت إنشائه وجواله
 * مقنَّعًا، ولا يحمل الجوال كاملًا ولا الاسم. طلب نادٍ آخر أو غير تجربة: `lead.not_found` بلا أثر.
 */
import { DomainError, err, maskSaudiMobile, ok, type Result } from "@masar/domain";
import type { Db } from "../client";
import { writeAudit, type StaffAuditActor } from "../commerce/audit";
import { inTransaction } from "../commerce/transaction";

export const LEAD_TRIAL_RESET_ACTION = "lead_trial_reset";
const MASK_VISIBLE_DIGITS = 4;

export interface ResetTrialLeadInput {
  readonly clubId: string;
  readonly leadId: string;
  readonly actor: StaffAuditActor;
  readonly now: Date;
}

export async function resetTrialLead(
  db: Db,
  input: ResetTrialLeadInput,
): Promise<Result<null, DomainError>> {
  return inTransaction(db, async (tx) => {
    const lead = await tx.leadRequest.findFirst({
      where: { id: input.leadId, clubId: input.clubId, kind: "trial" },
      select: { id: true, kind: true, mobile: true, createdAt: true },
    });
    if (lead === null) {
      return err(new DomainError("not_found", "lead.not_found"));
    }
    await writeAudit(tx, {
      clubId: input.clubId,
      entityType: "club",
      entityId: input.clubId,
      action: LEAD_TRIAL_RESET_ACTION,
      fromState: null,
      toState: null,
      actor: input.actor,
      data: {
        leadId: lead.id,
        kind: lead.kind,
        numberMask: maskSaudiMobile(lead.mobile ?? "", MASK_VISIBLE_DIGITS),
        createdAt: lead.createdAt.toISOString(),
      },
      at: input.now,
    });
    await tx.leadRequest.delete({ where: { id: lead.id } });
    return ok(null);
  });
}
