/** حفظ الشكوى من الموقع وقراءة حالتها لصاحبها (القرار 185). المدخل متحقَّق منه في الخادم، وقيود الجدول حاجز ثانٍ. */
import { randomBytes } from "node:crypto";
import {
  COMPLAINT_REFERENCE_BYTES,
  complaintReference,
  type ComplaintCategory,
  type ComplaintStatus,
  type SaudiMobile,
} from "@masar/domain";
import type { Db } from "../client";
import { ensureTransaction, type Tx } from "../commerce/transaction";
import { auditComplaint } from "./actions";
import { asStatus } from "./codes";

export interface ComplaintInput {
  readonly clubId: string;
  readonly category: ComplaintCategory;
  readonly description: string;
  readonly name: string;
  readonly mobile: SaudiMobile;
  readonly email: string | null;
  readonly relatedNumber: string | null;
  readonly locale: "ar" | "en";
  readonly now: Date;
}

/** سقف ما يُحفظ للنادي منذ `since`: حاجز إغراق لا قاعدة عمل. */
export interface ComplaintCap {
  readonly limit: number;
  readonly since: Date;
}

/** إرسال النموذج نفسه مرتين (ضغطة ثانية، تحديث الصفحة) خلال هذه المدة طلب واحد برقمه الأول. */
const REPEAT_WINDOW_MS = 600_000;

async function repeated(tx: Tx, input: ComplaintInput): Promise<string | null> {
  const row = await tx.complaint.findFirst({
    where: {
      clubId: input.clubId,
      mobile: input.mobile,
      createdAt: { gte: new Date(input.now.getTime() - REPEAT_WINDOW_MS) },
      category: input.category,
      description: input.description,
      name: input.name,
      email: input.email,
      relatedNumber: input.relatedNumber,
    },
    orderBy: { createdAt: "desc" },
    select: { reference: true },
  });
  return row?.reference ?? null;
}

/**
 * يحفظ الشكوى ويرجع رقمها المرجعي، أو null إن بُلغ السقف ولم يُكتب شيء. قفل استشاري للنادي يسلسل
 * الإرسال: ضغطتان متزامنتان صف واحد، والسقف لا يُتجاوز. سطر التدقيق في المعاملة نفسها بالمعرّف وحده.
 */
export function submitComplaint(
  db: Db,
  input: ComplaintInput,
  cap: ComplaintCap,
): Promise<string | null> {
  return ensureTransaction(db, async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`complaint:${input.clubId}`}, 0))`;
    const existing = await repeated(tx, input);
    if (existing !== null) {
      return existing;
    }
    const stored = await tx.complaint.count({
      where: { clubId: input.clubId, createdAt: { gte: cap.since } },
    });
    if (stored >= cap.limit) {
      return null;
    }
    const { now, ...fields } = input;
    const row = await tx.complaint.create({
      data: {
        ...fields,
        reference: complaintReference(randomBytes(COMPLAINT_REFERENCE_BYTES)),
        statusChangedAt: now,
        createdAt: now,
      },
      select: { id: true, reference: true },
    });
    await auditComplaint(tx, {
      clubId: input.clubId,
      actor: "customer",
      action: "complaint_submitted",
      data: { complaintId: row.id },
      at: now,
    });
    return row.reference;
  });
}

/** كل ما يراه صاحب الشكوى: الحالة وتاريخاها. لا تصنيف ولا نص ولا قسم ولا مسؤول. */
export interface ComplaintProgress {
  readonly status: ComplaintStatus;
  readonly createdAt: Date;
  readonly statusChangedAt: Date;
}

/** الرقم المرجعي والجوال معًا في استعلام واحد: خطأ أيهما يرجع null بلا تمييز. */
export async function findComplaintProgress(
  db: Db,
  key: { readonly clubId: string; readonly reference: string; readonly mobile: SaudiMobile },
): Promise<ComplaintProgress | null> {
  const row = await db.complaint.findFirst({
    where: { clubId: key.clubId, reference: key.reference, mobile: key.mobile },
    select: { status: true, createdAt: true, statusChangedAt: true },
  });
  return row === null ? null : { ...row, status: asStatus(row.status) };
}
