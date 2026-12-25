import type { CoachScanReview, SavedBodyScan, SavedFormScan } from "@/server/online/portal";

/**
 * شكل صفوف البيانات الصحية كما تعرضها اللوحة: أنواع وحدها بلا قراءة. مكوّنات العرض تستورد الشكل من هنا،
 * فيبقى `health.ts` (القراءة المدقَّقة، القرار 159) مستوردًا من صفحتيه وحدهما كما يفرض
 * `guard-coverage.test.ts`.
 */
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
