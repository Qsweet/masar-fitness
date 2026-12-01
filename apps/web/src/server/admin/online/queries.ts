import "server-only";
import { programSchema, type Program } from "@/features/online/model";
import { getDb } from "@/server/db";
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
  readonly expiresAt: Date | null;
  readonly surveyCompleted: boolean;
  readonly completedSessions: number;
  readonly totalSessions: number;
  readonly loggedSets: number;
}

/** مؤشرات لوحة عَزْم الرقمي داخل /admin/online مقصورة على النادي. */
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

/** قائمة برامج وعروض عَزْم مع محتواها المنظَّم للتحرير الفوري. */
export async function listAdminDigitalOffers(clubId: string): Promise<AdminDigitalOfferRow[]> {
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
    program: programSchema.parse(row.content),
  }));
}

/** صندوق تذاكر وأسئلة المشتركين للمدربين مع تصفية النادي وفك تشفير النصوص الحساسة. */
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
      subscriberEmail: row.enrollment.email,
      programNameAr: row.enrollment.offer.version.product.nameAr,
      question: revealText(row.question, purpose),
      answer: row.answer === null ? null : revealText(row.answer, purpose),
      status: row.status,
      createdAt: row.createdAt,
      resolvedAt: row.resolvedAt,
    };
  });
}

/** قائمة مشتركي عَزْم وحالات تفعيلهم وإنجازهم. */
export async function listAdminDigitalEnrollments(clubId: string): Promise<AdminEnrollmentRow[]> {
  const rows = await getDb().digitalEnrollment.findMany({
    where: { offer: { version: { product: { clubId } } } },
    include: {
      offer: { include: { version: { include: { product: true } } } },
      activity: { select: { completedAt: true } },
      _count: { select: { workoutSets: true } },
    },
    orderBy: { termsAcceptedAt: "desc" },
    take: MAX_LIST_ROWS,
  });
  return rows.map((row) => {
    const program = programSchema.parse(row.offer.content);
    return {
      orderId: row.orderId,
      email: row.email,
      programNameAr: row.offer.version.product.nameAr,
      grantedAt: row.grantedAt,
      expiresAt: row.expiresAt,
      surveyCompleted: row.surveyCompletedAt !== null,
      completedSessions: row.activity.filter((a) => a.completedAt !== null).length,
      totalSessions: program.sessions.length,
      loggedSets: row._count.workoutSets,
    };
  });
}
