import "server-only";
import { Prisma } from "@masar/db";
import type { ProofTx } from "./email-proof";

/** يحذف ما كتبه المشترك في هذه الطلبات: ملفه وقياساته وتذاكره وتمارينه. الاشتراك والفاتورة يبقيان. */
export async function eraseMemberData(tx: ProofTx, orderIds: readonly string[]): Promise<void> {
  const where = { orderId: { in: [...orderIds] } };
  await tx.digitalEnrollment.updateMany({
    where,
    data: {
      profile: Prisma.DbNull,
      profileRevision: { increment: 1 },
      surveyCompletedAt: null,
      reminderTime: null,
    },
  });
  await tx.digitalMeasure.deleteMany({ where });
  await tx.digitalReadiness.deleteMany({ where });
  await tx.digitalWorkoutSet.deleteMany({ where });
  await tx.digitalHydration.deleteMany({ where });
  await tx.digitalSupportCase.deleteMany({ where });
  await tx.digitalActivity.deleteMany({ where });
}
