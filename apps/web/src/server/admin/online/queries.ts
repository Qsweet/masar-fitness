import "server-only";
import { effectiveDigitalExpiry, type DigitalFreezeFacts } from "@masar/domain";
import { programSchema, type Program } from "@/features/online/model";
import { getDb } from "@/server/db";
import {
  readExtendedProfile,
  type CoachScanReview,
  type SavedBodyScan,
  type SavedFormScan,
} from "@/server/online/portal";
import { revealText, supportCasePurpose } from "@/server/online/vault";

const MAX_LIST_ROWS = 100;

export interface AdminOnlineOverview {
  readonly offersCount: number;
  readonly activeEnrollments: number;
  readonly openCases: number;
  readonly totalSetsLogged: number;
}

export interface AdminDigitalOfferRow {
  readonly versionId: string;
  readonly productNameAr: string;
  readonly productSlug: string;
  readonly priceMinor: number;
  readonly currency: string;
  readonly accessDays: number;
  readonly termsVersion: string;
  readonly approvedAt: Date;
  readonly enrollmentsCount: number;
  /** النسخة المعروضة للبيع الآن؛ السابقة تبقى لمن اشترى بها. */
  readonly isCurrent: boolean;
  readonly program: Program;
}

export interface AdminSupportCaseRow {
  readonly id: string;
  readonly orderId: string;
  readonly subscriberEmail: string;
  readonly programNameAr: string;
  readonly question: string;
  readonly answer: string | null;
  readonly status: string;
  readonly createdAt: Date;
  readonly resolvedAt: Date | null;
}

export interface AdminEnrollmentRow {
  readonly orderId: string;
  readonly email: string;
  readonly programNameAr: string;
  readonly grantedAt: Date | null;
  /** النهاية الفعلية الآن: تشمل ما انقضى من تجميد مفتوح. */
  readonly expiresAt: Date | null;
  readonly freeze: DigitalFreezeFacts | null;
  readonly surveyCompleted: boolean;
  readonly completedSessions: number;
  readonly totalSessions: number;
  readonly loggedSets: number;
}

/** مؤشرات لوحة يلا ستارت الرقمي داخل /admin/online مقصورة على النادي. */
export async function readAdminOnlineOverview(clubId: string): Promise<AdminOnlineOverview> {
  const db = getDb();
  const offerScope = { version: { product: { clubId } } };
  const enrollmentScope = { offer: offerScope };
  const [offersCount, activeEnrollments, openCases, totalSetsLogged] = await Promise.all([
    db.digitalOffer.count({ where: offerScope }),
    db.digitalEnrollment.count({
      where: { ...enrollmentScope, grantedAt: { not: null } },
    }),
    db.digitalSupportCase.count({
      where: { enrollment: enrollmentScope, status: "open" },
    }),
    db.digitalWorkoutSet.count({
      where: { enrollment: enrollmentScope },
    }),
  ]);
  return { offersCount, activeEnrollments, openCases, totalSetsLogged };
}

/** قائمة برامج وعروض يلا ستارت مع محتواها المنظَّم للتحرير الفوري. */
export async function listAdminDigitalOffers(clubId: string): Promise<AdminDigitalOfferRow[]> {
  const now = new Date();
  const rows = await getDb().digitalOffer.findMany({
    where: { version: { product: { clubId } } },
    include: {
      version: { include: { product: true } },
      _count: { select: { enrollments: true } },
    },
    orderBy: { approvedAt: "desc" },
    take: MAX_LIST_ROWS,
  });
  return rows.map((row) => ({
    versionId: row.versionId,
    productNameAr: row.version.product.nameAr,
    productSlug: row.version.product.slug,
    priceMinor: row.version.priceMinor,
    currency: row.version.currency,
    accessDays: row.accessDays,
    termsVersion: row.termsVersion,
    approvedAt: row.approvedAt,
    enrollmentsCount: row._count.enrollments,
    isCurrent:
      row.version.validFrom <= now &&
      (row.version.validUntil === null || row.version.validUntil > now),
    program: programSchema.parse(row.content),
  }));
}

/** تقنيع البريد الإلكتروني للامتثال لنظام حماية البيانات الشخصية السعودي (PDPL المادة 11). */
function maskEmail(email: string): string {
  const atIndex = email.indexOf("@");
  if (atIndex <= 1) return "***";
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  return `${local.slice(0, 2)}***${domain}`;
}

/** صندوق تذاكر وأسئلة المشتركين للمدربين مع تصفية النادي وفك تشفير النصوص الحساسة وتقنيع البريد. */
export async function listAdminSupportCases(clubId: string): Promise<AdminSupportCaseRow[]> {
  const rows = await getDb().digitalSupportCase.findMany({
    where: { enrollment: { offer: { version: { product: { clubId } } } } },
    select: {
      id: true,
      orderId: true,
      question: true,
      answer: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      enrollment: {
        select: {
          email: true,
          offer: { select: { version: { select: { product: { select: { nameAr: true } } } } } },
        },
      },
    },
    orderBy: [{ status: "desc" }, { createdAt: "desc" }],
    take: MAX_LIST_ROWS,
  });
  return rows.map((row) => {
    const purpose = supportCasePurpose(row.orderId);
    return {
      id: row.id,
      orderId: row.orderId,
      subscriberEmail: maskEmail(row.enrollment.email),
      programNameAr: row.enrollment.offer.version.product.nameAr,
      question: revealText(row.question, purpose),
      answer: row.answer === null ? null : revealText(row.answer, purpose),
      status: row.status,
      createdAt: row.createdAt,
      resolvedAt: row.resolvedAt,
    };
  });
}

/** قائمة مشتركي يلا ستارت وحالات تفعيلهم وإنجازهم (بتحليل مخزّن مؤقتًا وتقنيع بريد PDPL). */
export async function listAdminDigitalEnrollments(clubId: string): Promise<AdminEnrollmentRow[]> {
  const rows = await getDb().digitalEnrollment.findMany({
    where: { offer: { version: { product: { clubId } } } },
    select: {
      orderId: true,
      versionId: true,
      email: true,
      grantedAt: true,
      expiresAt: true,
      freeze: { select: { requestedDays: true, startedAt: true, endedAt: true } },
      surveyCompletedAt: true,
      offer: {
        select: {
          content: true,
          version: { select: { product: { select: { nameAr: true } } } },
        },
      },
      _count: {
        select: {
          activity: { where: { completedAt: { not: null } } },
          workoutSets: true,
        },
      },
    },
    orderBy: { termsAcceptedAt: "desc" },
    take: MAX_LIST_ROWS,
  });
  const now = new Date();
  const sessionCounts = new Map<string, number>();
  return rows.map((row) => {
    let totalSessions = sessionCounts.get(row.versionId);
    if (totalSessions === undefined) {
      const parsed = programSchema.safeParse(row.offer.content);
      totalSessions = parsed.success ? parsed.data.sessions.length : 0;
      sessionCounts.set(row.versionId, totalSessions);
    }
    return {
      orderId: row.orderId,
      email: maskEmail(row.email),
      programNameAr: row.offer.version.product.nameAr,
      grantedAt: row.grantedAt,
      expiresAt: row.expiresAt && effectiveDigitalExpiry(row.expiresAt, row.freeze, now),
      freeze: row.freeze,
      surveyCompleted: row.surveyCompletedAt !== null,
      completedSessions: row._count.activity,
      totalSessions,
      loggedSets: row._count.workoutSets,
    };
  });
}

export interface AdminMemberScanRow {
  readonly orderId: string;
  readonly subscriberEmail: string;
  readonly programNameAr: string;
  readonly gender: "male" | "female" | undefined;
  readonly femaleStage: "standard" | "pregnant" | "postpartum_nursing" | undefined;
  readonly bodyScanBaseline: SavedBodyScan | undefined;
  readonly bodyScanLatest: SavedBodyScan | undefined;
  readonly lastFormScan: SavedFormScan | undefined;
  readonly coachScanReview: CoachScanReview | undefined;
}

/** لوحة مراجعة مسوحات القوام (33 نقطة) وتحليل التمارين 3D للمشتركين بإشراف المدرب المعتمد. */
export async function listAdminMemberScans(clubId: string): Promise<AdminMemberScanRow[]> {
  const rows = await getDb().digitalEnrollment.findMany({
    where: {
      offer: { version: { product: { clubId } } },
      profileRevision: { gt: 0 },
    },
    select: {
      orderId: true,
      email: true,
      profile: true,
      offer: { select: { version: { select: { product: { select: { nameAr: true } } } } } },
    },
    orderBy: [{ profileRevision: "desc" }, { termsAcceptedAt: "desc" }],
    take: MAX_LIST_ROWS,
  });

  const result: AdminMemberScanRow[] = [];
  for (const row of rows) {
    const meta = readExtendedProfile(row.orderId, row.profile);
    const hasScan =
      meta.bodyScanBaseline !== undefined ||
      meta.bodyScanLatest !== undefined ||
      meta.lastFormScan !== undefined;
    if (!hasScan) continue;
    result.push({
      orderId: row.orderId,
      subscriberEmail: maskEmail(row.email),
      programNameAr: row.offer.version.product.nameAr,
      gender: meta.gender,
      femaleStage: meta.femaleStage,
      bodyScanBaseline: meta.bodyScanBaseline,
      bodyScanLatest: meta.bodyScanLatest,
      lastFormScan: meta.lastFormScan,
      coachScanReview: meta.coachScanReview,
    });
  }
  return result;
}
