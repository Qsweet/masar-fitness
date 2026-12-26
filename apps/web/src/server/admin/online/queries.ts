import "server-only";
import { effectiveDigitalExpiry, type DigitalFreezeFacts, type ProductStatus } from "@masar/domain";
import { STANDALONE_ENROLLMENT } from "@masar/db";
import { programSchema, type Program } from "@/features/online/model";
import { getDb } from "@/server/db";
import { maskEmail } from "./mask-email";

const MAX_LIST_ROWS = 100;

export interface AdminOnlineOverview {
  readonly offersCount: number;
  readonly activeEnrollments: number;
  readonly openCases: number;
  readonly totalSetsLogged: number;
}

export interface AdminDigitalOfferRow {
  readonly versionId: string;
  readonly productId: string;
  readonly productStatus: ProductStatus;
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
      where: { ...enrollmentScope, ...STANDALONE_ENROLLMENT, grantedAt: { not: null } },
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
    productId: row.version.productId,
    productStatus: row.version.product.status,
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

/** إنجاز مدة مدفوعة: محفوظ على طلبها، والحساب المجدَّد مجموع مدده (القرار 180). */
const PROGRESS_SELECT = {
  versionId: true,
  offer: {
    select: { content: true, version: { select: { product: { select: { nameAr: true } } } } },
  },
  _count: {
    select: { activity: { where: { completedAt: { not: null } } }, workoutSets: true },
  },
} as const;

/** عدد جلسات كل نسخة، بتحليل محتواها مرة واحدة لكل القائمة. */
function sessionCounter() {
  const counts = new Map<string, number>();
  return (versionId: string, content: unknown): number => {
    const known = counts.get(versionId);
    if (known !== undefined) return known;
    const parsed = programSchema.safeParse(content);
    const count = parsed.success ? parsed.data.sessions.length : 0;
    counts.set(versionId, count);
    return count;
  };
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** صف لكل حساب: التجديد المربوط لا يظهر مشتركًا ثانيًا. يعرض قائمة مشتركي يلا ستارت وحالات تفعيلهم وإنجازهم (بتحليل مخزّن مؤقتًا وتقنيع بريد PDPL). */
export async function listAdminDigitalEnrollments(clubId: string): Promise<AdminEnrollmentRow[]> {
  const rows = await getDb().digitalEnrollment.findMany({
    where: { offer: { version: { product: { clubId } } }, ...STANDALONE_ENROLLMENT },
    select: {
      orderId: true,
      email: true,
      grantedAt: true,
      expiresAt: true,
      freeze: { select: { requestedDays: true, startedAt: true, endedAt: true } },
      surveyCompletedAt: true,
      ...PROGRESS_SELECT,
      renewals: {
        where: { linkedAt: { not: null } },
        select: { enrollment: { select: PROGRESS_SELECT } },
      },
    },
    orderBy: { termsAcceptedAt: "desc" },
    take: MAX_LIST_ROWS,
  });
  const now = new Date();
  const sessionCount = sessionCounter();
  return rows.map((row) => {
    const periods = [row, ...row.renewals.map(({ enrollment }) => enrollment)];
    return {
      orderId: row.orderId,
      email: maskEmail(row.email),
      programNameAr: row.offer.version.product.nameAr,
      grantedAt: row.grantedAt,
      expiresAt: row.expiresAt && effectiveDigitalExpiry(row.expiresAt, row.freeze, now),
      freeze: row.freeze,
      surveyCompleted: row.surveyCompletedAt !== null,
      completedSessions: sum(periods.map(({ _count }) => _count.activity)),
      totalSessions: sum(
        periods.map(({ versionId, offer }) => sessionCount(versionId, offer.content)),
      ),
      loggedSets: sum(periods.map(({ _count }) => _count.workoutSets)),
    };
  });
}
