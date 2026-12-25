/**
 * حفظ طلبات الزوار (القرار 162): تذكرة التجربة المجانية واستفسار «تواصل معنا». المدخل هنا مُتحقَّق منه
 * في الخادم؛ وقيود الجدول (`lead_requests_kind_shape` وأخواته) حاجز ثانٍ. الاستفسار المكرر يُحفظ صفًّا جديدًا
 * والقائمة تعرض عدده؛ التجربة واحدة لكل جوال (`claimTrialPass`).
 */
import { trialPassExpiry, type SaudiMobile, type TrialGoal, type TrialSlot } from "@masar/domain";
import type { Db } from "../client";
import { isUniqueViolation } from "../commerce/sql-errors";

const TRIAL_MOBILE_UNIQUE = "lead_requests_club_trial_mobile_key";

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

/** التذكرة كما يراها الزائر والاستقبال. */
export interface TrialPass {
  readonly id: string;
  readonly code: string;
  readonly expiresAt: Date;
}

export interface TrialPassClaim extends TrialPass {
  /** `issued`: صف جديد كُتب الآن. `existing`: للجوال تذكرة محفوظة من قبل، ولم يُكتب شيء. */
  readonly status: "issued" | "existing";
}

/** تذكرة هذا الجوال المحفوظة في النادي، أو null. صالحة أو منتهية: يقارن المستدعي `expiresAt` بالآن. */
export async function findTrialPass(
  db: Db,
  clubId: string,
  mobile: SaudiMobile,
): Promise<TrialPass | null> {
  const row = await db.leadRequest.findFirst({
    where: { clubId, kind: "trial", mobile },
    select: { id: true, trialCode: true, trialExpiresAt: true },
  });
  const code = row?.trialCode ?? null;
  const expiresAt = row?.trialExpiresAt ?? null;
  if (row === null || code === null || expiresAt === null) {
    return null;
  }
  return { id: row.id, code, expiresAt };
}

/**
 * تجربة واحدة لكل جوال في النادي ما دام صفها محفوظًا (قرار المالك 2026-12-25): إن وُجدت تذكرة رجعت هي ولم
 * يُكتب صف. طلبان متزامنان: الفريد الجزئي `lead_requests_club_trial_mobile_key` يرفض الثاني، فيقرأ تذكرة
 * الأول ويرجعها.
 */
export async function claimTrialPass(db: Db, input: TrialLeadInput): Promise<TrialPassClaim> {
  const existing = await findTrialPass(db, input.clubId, input.mobile);
  if (existing !== null) {
    return { ...existing, status: "existing" };
  }
  const expiresAt = trialPassExpiry(input.now);
  try {
    const { id } = await db.leadRequest.create({
      data: {
        clubId: input.clubId,
        kind: "trial",
        name: input.name,
        mobile: input.mobile,
        locale: input.locale,
        trialGoal: input.goal,
        trialSlot: input.slot,
        trialCode: input.code,
        trialExpiresAt: expiresAt,
        createdAt: input.now,
      },
      select: { id: true },
    });
    return { id, code: input.code, expiresAt, status: "issued" };
  } catch (error) {
    const winner = isUniqueViolation(error, TRIAL_MOBILE_UNIQUE)
      ? await findTrialPass(db, input.clubId, input.mobile)
      : null;
    if (winner === null) {
      throw error;
    }
    return { ...winner, status: "existing" };
  }
}

/** عدد ما حُفظ للنادي منذ `since`: للسقف اليومي (حاجز إغراق، لا قاعدة عمل). */
export function countLeadsSince(db: Db, clubId: string, since: Date): Promise<number> {
  return db.leadRequest.count({ where: { clubId, createdAt: { gte: since } } });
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
