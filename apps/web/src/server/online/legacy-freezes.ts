import "server-only";
import type { Db } from "@masar/db";
import { z } from "zod";
import { freezeRequestSchema } from "./profile-reader";
import { reveal } from "./vault";

const BATCH_SIZE = 200;
const READ_TIMEOUT_MS = 300_000;
const legacyProfileSchema = z.object({ freezeRequest: freezeRequestSchema.optional() });

export interface LegacyFreezeRow {
  readonly reference: string;
  readonly requestedDays: number;
  readonly requestedAt: string;
  /** `resumed`: استأنف بالكود القديم. `dismissed`: أغلق البطاقة بعد القرار 138 ولم يستأنف. */
  readonly status: "active" | "resumed" | "dismissed";
}

export interface LegacyFreezeReport {
  readonly scanned: number;
  readonly rows: readonly LegacyFreezeRow[];
  /** أرقام طلبات تعذّر فك ملفها أو فهمه: لا يُعرف هل فيها تجميد، فلا تُعدّ «بلا تجميد». */
  readonly unreadable: readonly string[];
}

function readLegacyRequest(orderId: string, profile: unknown) {
  if (typeof profile !== "string") return null;
  try {
    return legacyProfileSchema.parse(reveal(profile, `profile:${orderId}`));
  } catch {
    return null;
  }
}

/**
 * من جمّد بالكود القديم (القرار 138-4): رقم الطلب والمدة والتاريخ والحالة فقط، بلا بريد ولا اسم ولا سبب ولا
 * شيء آخر من الملف. المعاملة نفسها للقراءة فقط، فالقاعدة ترفض أي كتابة لا الكود وحده.
 */
export async function reportLegacyFreezes(db: Db): Promise<LegacyFreezeReport> {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const rows: LegacyFreezeRow[] = [];
      const unreadable: string[] = [];
      let scanned = 0;
      let after: string | undefined;
      for (;;) {
        const batch = await tx.digitalEnrollment.findMany({
          where: { profileRevision: { gt: 0 }, ...(after && { orderId: { gt: after } }) },
          select: { orderId: true, profile: true, order: { select: { reference: true } } },
          orderBy: { orderId: "asc" },
          take: BATCH_SIZE,
        });
        for (const { orderId, profile, order } of batch) {
          if (profile === null) continue;
          scanned += 1;
          const parsed = readLegacyRequest(orderId, profile);
          if (parsed === null) unreadable.push(order.reference);
          else if (parsed.freezeRequest) {
            const { days, requestedAtIso, status, dismissedAtIso } = parsed.freezeRequest;
            rows.push({
              reference: order.reference,
              requestedDays: days,
              requestedAt: requestedAtIso,
              status: dismissedAtIso === undefined ? status : "dismissed",
            });
          }
        }
        after = batch.at(-1)?.orderId;
        if (batch.length < BATCH_SIZE) return { scanned, rows, unreadable };
      }
    },
    { timeout: READ_TIMEOUT_MS, isolationLevel: "RepeatableRead" },
  );
}
