/**
 * حفظ طلبات الزوار (القرار 162): تذكرة التجربة المجانية واستفسار «تواصل معنا». المدخل هنا مُتحقَّق منه
 * في الخادم؛ وقيود الجدول (`lead_requests_kind_shape` وأخواته) حاجز ثانٍ. لا قاعدة أهلية هنا: الطلب المكرر
 * يُحفظ صفًّا جديدًا، والقائمة تعرض عدده.
 */
import type { SaudiMobile, TrialGoal, TrialSlot } from "@masar/domain";
import type { Db } from "../client";

interface LeadBase {
  readonly clubId: string;
  readonly name: string;
  readonly locale: "ar" | "en";
  readonly now: Date;
}

export interface TrialLeadInput extends LeadBase {
  readonly mobile: SaudiMobile;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  /** الرمز الذي يصدره الخادم ويراه الزائر. */
  readonly code: string;
}

export interface ContactLeadInput extends LeadBase {
  /** E.164 حين يكون سعوديًا صحيحًا، وإلا أرقام ما كتبه الزائر، أو null إن ترك الحقل. */
  readonly mobile: string | null;
  readonly interest: string;
  readonly message: string | null;
}

export async function storeTrialLead(db: Db, input: TrialLeadInput): Promise<{ id: string }> {
  return db.leadRequest.create({
    data: {
      clubId: input.clubId,
      kind: "trial",
      name: input.name,
      mobile: input.mobile,
      locale: input.locale,
      trialGoal: input.goal,
      trialSlot: input.slot,
      trialCode: input.code,
      createdAt: input.now,
    },
    select: { id: true },
  });
}

export async function storeContactLead(db: Db, input: ContactLeadInput): Promise<{ id: string }> {
  return db.leadRequest.create({
    data: {
      clubId: input.clubId,
      kind: "contact",
      name: input.name,
      mobile: input.mobile,
      locale: input.locale,
      interest: input.interest,
      message: input.message,
      createdAt: input.now,
    },
    select: { id: true },
  });
}
