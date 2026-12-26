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
import {
  DIGITAL_ACCOUNT_SELECT,
  digitalAccountFacts,
  lockDigitalEnrollments,
} from "./digital-account";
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

/** الاشتراك مقفولًا، بتجميد الحساب كله: التجديد لا يفتح تجميدًا ثانيًا (القرار 180). */
async function lockEnrollment(tx: Tx, orderId: string) {
  await lockDigitalEnrollments(tx, [orderId]);
  const row = await tx.digitalEnrollment.findUnique({
    where: { orderId },
    select: { ...DIGITAL_ACCOUNT_SELECT, order: { select: { status: true, clubId: true } } },
  });
  return row && { ...digitalAccountFacts(row), ownFreeze: row.freeze, clubId: row.order.clubId };
}

function freezeNotFound() {
  return err(new DomainError("not_found", "digital_freeze.not_found"));
}

/** يبدأ التجميد الوحيد للحساب. تكرار الطلب نفسه والتجميد قائم نجاح بلا كتابة. */
export async function startDigitalEnrollmentFreeze(
  db: Db,
  input: StartDigitalFreezeInput,
): Promise<Result<StartedDigitalFreeze, DomainError>> {
  const { orderId, requestedDays, now } = input;
  return inTransaction<StartedDigitalFreeze>(db, async (tx) => {
    const enrollment = await lockEnrollment(tx, orderId);
    if (enrollment === null) return freezeNotFound();
    const decision = decideDigitalFreezeStart(enrollment, requestedDays, now);
    if (!decision.ok) return decision;
    if (decision.value === "replay") return ok({ replayed: true });
    await tx.digitalEnrollmentFreeze.create({ data: { orderId, requestedDays, startedAt: now } });
    await writeAudit(tx, {
      clubId: enrollment.clubId,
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

/** يغلق تجميد الاشتراك في معاملة المستدعي، والصف مقفول. */
export async function closeEnrollmentFreeze(
  tx: Tx,
  orderId: string,
  now: Date,
): Promise<Result<EndedDigitalFreeze, DomainError>> {
  const enrollment = await lockEnrollment(tx, orderId);
  if (!enrollment?.ownFreeze || enrollment.expiresAt === null) return freezeNotFound();
  const { ownFreeze } = enrollment;
  if (ownFreeze.endedAt !== null) {
    return ok({ replayed: true, expiresAt: enrollment.expiresAt, freeze: ownFreeze });
  }
  const { endedAt, creditedMs, automatic } = closeDigitalFreeze(ownFreeze, now);
  const expiresAt = new Date(enrollment.expiresAt.getTime() + creditedMs);
  // الترتيب لازم: محفّز الاشتراك لا يقبل النهاية الجديدة إلا بعد أن يرى رصيد التجميد المغلق
  const freeze = await tx.digitalEnrollmentFreeze.update({
    where: { orderId },
    data: { endedAt, creditedMs },
  });
  await tx.digitalEnrollment.update({ where: { orderId }, data: { expiresAt } });
  await writeAudit(tx, {
    clubId: enrollment.clubId,
    entityType: "digital_enrollment",
    entityId: orderId,
    action: "online.freeze.ended",
    fromState: "frozen",
    toState: "active",
    actor: automatic ? "system" : "customer",
    data: { creditedMs, endedAt: endedAt.toISOString(), expiresAt: expiresAt.toISOString() },
    at: now,
  });
  return ok({ replayed: false, expiresAt, freeze });
}

/**
 * يغلق التجميد ويمدّد نهاية الاشتراك بما انقضى فعلًا، بحد أقصى المدة المطلوبة: باستئناف المشترك، أو بتسوية
 * تجميد انقضت مدته (الفاعل حينها `system`). تجميد مغلق سلفًا نجاح بلا كتابة، فلا يُضاف الرصيد مرتين.
 */
export async function endDigitalEnrollmentFreeze(
  db: Db,
  { orderId, now }: EndDigitalFreezeInput,
): Promise<Result<EndedDigitalFreeze, DomainError>> {
  return inTransaction<EndedDigitalFreeze>(db, (tx) => closeEnrollmentFreeze(tx, orderId, now));
}
