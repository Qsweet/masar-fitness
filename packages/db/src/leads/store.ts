/**
 * حفظ طلبات الزوار (القرار 162): تذكرة التجربة المجانية واستفسار «تواصل معنا». المدخل هنا مُتحقَّق منه
 * في الخادم؛ وقيود الجدول (`lead_requests_kind_shape` وأخواته) حاجز ثانٍ. الاستفسار المكرر يُحفظ صفًّا جديدًا
 * والقائمة تعرض عدده؛ التجربة واحدة لكل جوال (`claimTrialPass`).
 */
import {
  trialPassExpiry,
  type Attribution,
  type SaudiMobile,
  type TrialGoal,
  type TrialSlot,
} from "@masar/domain";
import type { Db } from "../client";
import type { Prisma } from "../generated/prisma/client";
import { isUniqueViolation } from "../commerce/sql-errors";
import { campaignOf } from "../tracking/campaign";

const TRIAL_MOBILE_UNIQUE = "lead_requests_club_trial_mobile_key";

interface LeadBase {
  readonly clubId: string;
  readonly name: string;
  readonly locale: "ar" | "en";
  readonly now: Date;
  /** لمستا الزائر من كوكي الإسناد: يُحفظ منهما اسم الحملة ومنصتها بلا معرّف نقر (القرار 208). */
  readonly attribution?: Attribution | null;
}

export interface TrialLeadInput extends LeadBase {
  readonly mobile: SaudiMobile;
  readonly goal: TrialGoal;
  readonly slot: TrialSlot;
  /** الرمز الذي يصدره الخادم ويراه الزائر. */
  readonly code: string;
  /** سطر «اختبر لياقتك» يكتبه الخادم (القرار 195)، أو غائب من نموذج الزيارة. */
  readonly message?: string | null;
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

/** السقف اليومي للنادي: حاجز إغراق، لا قاعدة عمل. `since` بداية النافذة. */
export interface LeadDailyCap {
  readonly limit: number;
  readonly since: Date;
}

type LeadData = Prisma.LeadRequestUncheckedCreateInput;

/**
 * الإدراج تحت السقف جملة واحدة منطقيًا: قفل استشاري للنادي داخل المعاملة، ثم العدّ، ثم الإدراج. طلبات
 * متزامنة تنتظر القفل وتعدّ بعد التزام من سبقها، فلا يتجاوز المحفوظ السقف. null: بُلغ السقف ولم يُكتب صف.
 */
async function insertLead(
  db: Db,
  data: LeadData,
  cap: LeadDailyCap | undefined,
): Promise<{ id: string } | null> {
  if (cap === undefined) {
    return db.leadRequest.create({ data, select: { id: true } });
  }
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`lead_cap:${data.clubId}`}, 0))`;
    const stored = await tx.leadRequest.count({
      where: { clubId: data.clubId, createdAt: { gte: cap.since } },
    });
    return stored >= cap.limit ? null : tx.leadRequest.create({ data, select: { id: true } });
  });
}

/** استفسار التأهيل بلا حملة: اسمها قد يدل على حالة صحية (القرار 173). */
const PRIVATE_INTEREST = "rehab";

function campaignPart(input: LeadBase): Pick<LeadData, "attribution"> {
  const attribution = campaignOf(input.attribution);
  return attribution === null ? {} : { attribution };
}

function trialData(input: TrialLeadInput, expiresAt: Date): LeadData {
  return {
    clubId: input.clubId,
    kind: "trial",
    name: input.name,
    mobile: input.mobile,
    locale: input.locale,
    trialGoal: input.goal,
    trialSlot: input.slot,
    trialCode: input.code,
    trialExpiresAt: expiresAt,
    message: input.message ?? null,
    ...campaignPart(input),
    createdAt: input.now,
  };
}

/**
 * تجربة واحدة لكل جوال في النادي ما دام صفها محفوظًا (قرار المالك 2026-12-25): إن وُجدت تذكرة رجعت هي ولم
 * يُكتب صف. طلبان متزامنان: الفريد الجزئي `lead_requests_club_trial_mobile_key` يرفض الثاني، فيقرأ تذكرة
 * الأول ويرجعها. مع `cap`: null إن بُلغ السقف اليومي ولا تذكرة محفوظة.
 */
export async function claimTrialPassUnderCap(
  db: Db,
  input: TrialLeadInput,
  cap: LeadDailyCap | undefined,
): Promise<TrialPassClaim | null> {
  const existing = await findTrialPass(db, input.clubId, input.mobile);
  if (existing !== null) {
    return { ...existing, status: "existing" };
  }
  const expiresAt = trialPassExpiry(input.now);
  try {
    const row = await insertLead(db, trialData(input, expiresAt), cap);
    return row === null ? null : { id: row.id, code: input.code, expiresAt, status: "issued" };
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

/** بلا سقف (الاختبارات والبذر): الصف يُكتب دائمًا ما لم تكن للجوال تذكرة. */
export async function claimTrialPass(db: Db, input: TrialLeadInput): Promise<TrialPassClaim> {
  const claim = await claimTrialPassUnderCap(db, input, undefined);
  if (claim === null) {
    throw new Error("uncapped trial claim returned no pass");
  }
  return claim;
}

function contactData(input: ContactLeadInput): LeadData {
  return {
    clubId: input.clubId,
    kind: "contact",
    name: input.name,
    mobile: input.mobile,
    locale: input.locale,
    interest: input.interest,
    message: input.message,
    ...(input.interest === PRIVATE_INTEREST ? {} : campaignPart(input)),
    createdAt: input.now,
  };
}

/** null: بُلغ السقف اليومي للنادي ولم يُكتب صف. */
export function storeContactLeadUnderCap(
  db: Db,
  input: ContactLeadInput,
  cap: LeadDailyCap,
): Promise<{ id: string } | null> {
  return insertLead(db, contactData(input), cap);
}

export async function storeContactLead(db: Db, input: ContactLeadInput): Promise<{ id: string }> {
  return db.leadRequest.create({ data: contactData(input), select: { id: true } });
}

/** عدد ما حُفظ للنادي منذ `since`: للقراءة والاختبار؛ السقف نفسه يُفحص داخل معاملة الإدراج. */
export async function countLeadsSince(db: Db, clubId: string, since: Date): Promise<number> {
  return db.leadRequest.count({ where: { clubId, createdAt: { gte: since } } });
}
