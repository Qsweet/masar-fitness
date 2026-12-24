/**
 * تجميد اشتراك يلا ستارت (القرار 138). كل عملية معاملة واحدة تقفل صف الاشتراك أولًا، فالطلبات المتزامنة
 * تتسلسل ويرى كلٌّ منها ما اعتمده سابقه. المحفّزان في الترحيل 20261224120000 يفرضان القاعدة نفسها على القاعدة.
 */
import {
  closeDigitalFreeze,
  decideDigitalFreezeStart,
  DomainError,
  err,
  ok,
  type DigitalFreezeDays,
  type Result,
} from "@masar/domain";
import type { Db } from "../client";
import type { DigitalEnrollmentFreeze } from "../generated/prisma/client";
import { writeAudit } from "./audit";
import { inTransaction, type Tx } from "./transaction";

export interface StartDigitalFreezeInput {
  readonly orderId: string;
  readonly requestedDays: DigitalFreezeDays;
  readonly now: Date;
}

export interface StartedDigitalFreeze {
  readonly replayed: boolean;
}

export interface EndDigitalFreezeInput {
  readonly orderId: string;
  readonly now: Date;
}

export interface EndedDigitalFreeze {
  readonly replayed: boolean;
  readonly expiresAt: Date;
  readonly freeze: DigitalEnrollmentFreeze;
}

async function lockEnrollment(tx: Tx, orderId: string) {
  await tx.$queryRaw`
    SELECT order_id::text AS id FROM digital_enrollments WHERE order_id = ${orderId}::uuid FOR UPDATE`;
  return tx.digitalEnrollment.findUnique({
    where: { orderId },
    select: {
      grantedAt: true,
      expiresAt: true,
      freeze: true,
      order: { select: { status: true, clubId: true } },
    },
  });
}

function freezeNotFound() {
  return err(new DomainError("not_found", "digital_freeze.not_found"));
}

/** يبدأ التجميد الوحيد للاشتراك. تكرار الطلب نفسه والتجميد قائم نجاح بلا كتابة. */
export async function startDigitalEnrollmentFreeze(
  db: Db,
  input: StartDigitalFreezeInput,
): Promise<Result<StartedDigitalFreeze, DomainError>> {
  const { orderId, requestedDays, now } = input;
  return inTransaction<StartedDigitalFreeze>(db, async (tx) => {
    const enrollment = await lockEnrollment(tx, orderId);
    if (enrollment === null) return freezeNotFound();
    const facts = { ...enrollment, orderStatus: enrollment.order.status };
    const decision = decideDigitalFreezeStart(facts, requestedDays, now);
    if (!decision.ok) return decision;
    if (decision.value === "replay") return ok({ replayed: true });
    await tx.digitalEnrollmentFreeze.create({ data: { orderId, requestedDays, startedAt: now } });
    await writeAudit(tx, {
      clubId: enrollment.order.clubId,
      entityType: "digital_enrollment",
      entityId: orderId,
      action: "online.freeze.started",
      fromState: "active",
      toState: "frozen",
      actor: "customer",
      data: { requestedDays },
      at: now,
    });
    return ok({ replayed: false });
  });
}

/**
 * يغلق التجميد ويمدّد نهاية الاشتراك بما انقضى فعلًا، بحد أقصى المدة المطلوبة: باستئناف المشترك، أو بتسوية
 * تجميد انقضت مدته (الفاعل حينها `system`). تجميد مغلق سلفًا نجاح بلا كتابة، فلا يُضاف الرصيد مرتين.
 */
export async function endDigitalEnrollmentFreeze(
  db: Db,
  { orderId, now }: EndDigitalFreezeInput,
): Promise<Result<EndedDigitalFreeze, DomainError>> {
  return inTransaction<EndedDigitalFreeze>(db, async (tx) => {
    const enrollment = await lockEnrollment(tx, orderId);
    if (!enrollment?.freeze || enrollment.expiresAt === null) return freezeNotFound();
    if (enrollment.freeze.endedAt !== null) {
      const { expiresAt, freeze } = enrollment;
      return ok({ replayed: true, expiresAt, freeze });
    }
    const { endedAt, creditedMs, automatic } = closeDigitalFreeze(enrollment.freeze, now);
    const expiresAt = new Date(enrollment.expiresAt.getTime() + creditedMs);
    // الترتيب لازم: محفّز الاشتراك لا يقبل النهاية الجديدة إلا بعد أن يرى رصيد التجميد المغلق
    const freeze = await tx.digitalEnrollmentFreeze.update({
      where: { orderId },
      data: { endedAt, creditedMs },
    });
    await tx.digitalEnrollment.update({ where: { orderId }, data: { expiresAt } });
    await writeAudit(tx, {
      clubId: enrollment.order.clubId,
      entityType: "digital_enrollment",
      entityId: orderId,
      action: "online.freeze.ended",
      fromState: "frozen",
      toState: "active",
      actor: automatic ? "system" : "customer",
      data: {
        creditedMs,
        endedAt: endedAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
      },
      at: now,
    });
    return ok({ replayed: false, expiresAt, freeze });
  });
}
