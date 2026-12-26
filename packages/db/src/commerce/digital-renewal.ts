/**
 * ربط شراء بحساب يلا ستارت (القرار 180): مباشرة عند الدفع لمن اشترى بجلسته الموثّقة، ومتأخرًا حين يثبت البريد.
 * النهاية في الحالين كأن الربط جرى لحظة الدفع، فلا يضيع يوم ولا يُحسب مرتين.
 */
import {
  DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES,
  digitalAccountEnd,
  digitalFreezeState,
  DomainError,
} from "@masar/domain";
import { writeAudit } from "./audit";
import { digitalAccountId, lockDigitalEnrollments, readDigitalAccount } from "./digital-account";
import { closeEnrollmentFreeze } from "./digital-freeze";
import type { Tx } from "./transaction";

interface LinkInput {
  readonly orderId: string;
  readonly accountId: string;
  readonly now: Date;
}

/** رصيد تجميد منتهية مدته يُحسب قبل المدة الجديدة، لا بعدها. */
export async function settleFreeze(
  tx: Tx,
  orderId: string,
  now: Date,
  always: boolean,
): Promise<void> {
  const freeze = await tx.digitalEnrollmentFreeze.findUnique({ where: { orderId } });
  const state = digitalFreezeState(freeze, now);
  if (state === "elapsed" || (always && state === "active")) {
    await closeEnrollmentFreeze(tx, orderId, now);
  }
}

/** يربط الشراء بالحساب ويمدّده. الصفان مقفولان، والشراء مدفوع وغير مربوط. */
async function link(tx: Tx, { orderId, accountId, now }: LinkInput): Promise<void> {
  await settleFreeze(tx, accountId, now, false);
  // للحساب تجميد واحد: تجميد قائم على شراء يُربط يُستأنف الآن ويُحفظ له ما انقضى منه
  await settleFreeze(tx, orderId, now, true);
  const account = await readDigitalAccount(tx, accountId);
  const added = await readDigitalAccount(tx, orderId);
  const expiresAt = digitalAccountEnd([...account.periods, ...added.periods], now);
  if (account.expiresAt === null || expiresAt === null) {
    throw new DomainError("invariant", "digital_renewal.not_granted");
  }
  const extendedMs = expiresAt.getTime() - account.expiresAt.getTime();
  // الترتيب لازم: محفّز الاشتراك لا يقبل النهاية الجديدة إلا بعد أن يرى الربط
  await tx.digitalRenewal.update({
    where: { orderId },
    data: { accountOrderId: accountId, linkedAt: now, extendedMs },
  });
  await tx.digitalEnrollment.update({ where: { orderId: accountId }, data: { expiresAt } });
  const { clubId } = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { clubId: true },
  });
  await writeAudit(tx, {
    clubId,
    entityType: "digital_enrollment",
    entityId: accountId,
    action: "online.renewal.linked",
    fromState: null,
    toState: null,
    actor: "system",
    data: { renewalOrderId: orderId, extendedMs, expiresAt: expiresAt.toISOString() },
    at: now,
  });
}

/**
 * قبل منح الشراء: يقفله مع الحساب الذي اشتراه صاحبه بجلسته، ويرد الحساب. null: شراء بلا جلسة، أو حساب صار هو
 * نفسه تجديدًا فيبقى الشراء منتظرًا حتى يثبت البريد. لا شيء من هذا يوقف تسجيل الدفعة.
 */
export async function lockRenewalAccount(tx: Tx, orderId: string): Promise<string | null> {
  const row = await tx.digitalRenewal.findUnique({ where: { orderId } });
  const accountId = row?.accountOrderId ?? null;
  if (accountId === null) return null;
  await lockDigitalEnrollments(tx, [orderId, accountId]);
  return (await digitalAccountId(tx, accountId)) === accountId ? accountId : null;
}

export async function linkPaidRenewal(tx: Tx, input: LinkInput): Promise<void> {
  const account = await tx.digitalEnrollment.findUnique({
    where: { orderId: input.accountId },
    select: { grantedAt: true },
  });
  if (!account?.grantedAt || account.grantedAt > input.now) return;
  await link(tx, input);
}

/**
 * شراء ينتظر الربط بهذا البريد: مدفوع، ومن هذا الإصدار، وليس له تجديدات. ما سبق الإصدار بلا صف في
 * `digital_renewals` فلا يدخل: تعويض تداخلاته قرار المالك.
 */
export function awaitingLinkWhere(email: string) {
  return {
    email,
    grantedAt: { not: null },
    renewal: { is: { linkedAt: null } },
    renewals: { none: {} },
    order: { status: { in: [...DIGITAL_ENROLLMENT_ACTIVE_ORDER_STATUSES] } },
  };
}

export interface LateLinkInput {
  readonly accountId: string;
  readonly email: string;
  /** المشتريات المقصودة وحدها: دخول صاحب البريد إلى حسابه لا يأخذ شراءً كتب غيره بريده خطأً. */
  readonly orderIds: readonly string[];
  readonly now: Date;
}

/**
 * يربط بالحساب مشتريات لاحقة بالبريد نفسه بعد أن ثبت البريد. يُستدعى داخل معاملة، ويقفل الحساب والمشتريات معًا،
 * ثم يقرأ تحت القفل: ما استُرد أو رُبط أثناء الانتظار لا يُربط. يرد أرقام ما رُبط.
 */
export async function linkLatePurchases(
  tx: Tx,
  { accountId, email, orderIds, now }: LateLinkInput,
): Promise<string[]> {
  await lockDigitalEnrollments(tx, [accountId, ...orderIds]);
  const account = await tx.digitalEnrollment.findUniqueOrThrow({
    where: { orderId: accountId },
    select: { grantedAt: true, renewal: { select: { linkedAt: true } } },
  });
  if (account.grantedAt === null || account.renewal?.linkedAt) return [];
  const waiting = await tx.digitalEnrollment.findMany({
    where: {
      ...awaitingLinkWhere(email),
      orderId: { in: [...orderIds], not: accountId },
      grantedAt: { gte: account.grantedAt },
    },
    orderBy: [{ grantedAt: "asc" }, { orderId: "asc" }],
    select: { orderId: true },
  });
  for (const { orderId } of waiting) await link(tx, { orderId, accountId, now });
  return waiting.map(({ orderId }) => orderId);
}
