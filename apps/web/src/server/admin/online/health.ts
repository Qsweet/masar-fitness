import "server-only";
import { recordHealthRead, staffActor, type HealthRead } from "@masar/db";
import { DomainError, hasPermission } from "@masar/domain";
import { getDb } from "@/server/db";
import {
  readExtendedProfile,
  type CoachScanReview,
  type SavedBodyScan,
  type SavedFormScan,
} from "@/server/online/portal";
import { revealText, supportCasePurpose } from "@/server/online/vault";
import type { StaffContext } from "../session";
import { maskEmail } from "./mask-email";

/**
 * قراءة الموظفين للبيانات الصحية (EA-042، القرار 159). هذا الملف وحده يفكها للوحة: كل قراءة تفحص
 * `health.read` هنا أيضًا لا في الصفحة وحدها، وتكتب سطر تدقيق قبل أن ترجع أي نص. فشل التدقيق يمنع العرض.
 */
type Reader = Pick<StaffContext, "staff">;

const MAX_LIST_ROWS = 100;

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

async function readSupportCases(clubId: string): Promise<AdminSupportCaseRow[]> {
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

async function readMemberScans(clubId: string): Promise<AdminMemberScanRow[]> {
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

async function auditedRead<Row extends { readonly orderId: string }>(
  { staff }: Reader,
  subject: HealthRead["subject"],
  read: (clubId: string) => Promise<Row[]>,
): Promise<Row[]> {
  if (!hasPermission(staff.role, "health.read")) {
    throw new DomainError("forbidden", "health.read_forbidden");
  }
  const rows = await read(staff.clubId);
  await recordHealthRead(getDb(), {
    clubId: staff.clubId,
    subject,
    orderIds: rows.map((row) => row.orderId),
    actor: staffActor(staff.id),
    now: new Date(),
  });
  return rows;
}

/** صندوق تذاكر وأسئلة المشتركين للمدربين داخل نادي الموظف، بنص مفكوك وبريد مقنَّع. */
export function listAdminSupportCases(reader: Reader): Promise<AdminSupportCaseRow[]> {
  return auditedRead(reader, "digital_support_case", readSupportCases);
}

/** مسوحات القوام (33 نقطة) وتحليل التمارين 3D للمشتركين بإشراف المدرب المعتمد. */
export function listAdminMemberScans(reader: Reader): Promise<AdminMemberScanRow[]> {
  return auditedRead(reader, "digital_enrollment", readMemberScans);
}
