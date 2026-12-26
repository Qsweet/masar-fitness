import "server-only";
import {
  activeDigitalEnrollmentWhere,
  awaitingLinkWhere,
  DIGITAL_ACCOUNT_SELECT,
  digitalAccountFacts,
} from "@masar/db";
import { digitalAccountEnd, type DigitalPeriod } from "@masar/domain";
import { getDb } from "../db";

/**
 * إثبات البريد (القرار 180، الدفعة 1). كوكي الشراء يثبت الدفع لا البريد: البريد يكتبه المشتري. والبريد يثبته
 * استهلاك رابط أُرسل إليه، ودليله صف `claim` مستهلك على الاشتراك. لذلك لا يُكتب `consumed_at` على رابط لغير هذا:
 * الرابط الملغى تُقدَّم نهايته، ورابط العبور من مضيف النادي يُحذف عند استعماله.
 *
 * على صف الجلسة `consumed_at` معناه «فُتحت بالبريد»؛ والفارغ جلسة من كوكي الشراء تنتهي حين يثبت البريد.
 */
export type ProofTx = Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0];

export const EMAIL_PROOF = { purpose: "claim", consumedAt: { not: null } } as const;

/** آخر إثبات للبريد على الاشتراك، لـ`lastOpened`. */
export const LAST_PROOF = {
  where: EMAIL_PROOF,
  orderBy: { consumedAt: "desc" },
  take: 1,
  select: { consumedAt: true },
} as const;

/**
 * الجلسة المقبولة على اشتراك: فُتحت بالبريد، أو لم يثبت بريده بعد. يغلق أيضًا ما صدر قبل هذا الكود بلا علامة:
 * جلسة قديمة على اشتراك فتحه صاحب البريد لا يُعرف مصدرها، فيعود صاحبها بالبريد مرة واحدة.
 */
export function admittedSessionWhere() {
  return {
    OR: [{ consumedAt: { not: null } }, { enrollment: { proofs: { none: EMAIL_PROOF } } }],
  };
}

/**
 * يسلسل إثبات البريد وإصدار جلسة الكوكي على الاشتراك نفسه، فلا تُكتب جلسة كوكي بعد حذفها. `NO KEY` لازم: إصدار
 * رابط يقفل صف الرابط ثم يطلب الاشتراك بالمفتاح الأجنبي، و`FOR UPDATE` يحجبه فيتشابكان.
 */
export async function lockEnrollmentAccess(tx: ProofTx, orderId: string): Promise<void> {
  await tx.$queryRaw`
    SELECT order_id::text AS id FROM digital_enrollments WHERE order_id = ${orderId}::uuid FOR NO KEY UPDATE`;
}

/**
 * هل فتح صاحب البريد هذا الاشتراك برابط وصله؟ بعدها لا يفتحه كوكي الشراء. وشراء رُبط بحساب مثله: الحساب لا
 * يفتحه كوكي شراء مدّده.
 */
export async function openedByEmail(
  client: Pick<ProofTx, "digitalEnrollment">,
  orderId: string,
): Promise<boolean> {
  const closed = await client.digitalEnrollment.findFirst({
    where: {
      orderId,
      OR: [{ proofs: { some: EMAIL_PROOF } }, { renewal: { is: { linkedAt: { not: null } } } }],
    },
    select: { orderId: true },
  });
  return closed !== null;
}

/** ينهي جلسات كوكي الشراء على الاشتراك. تُستدعى تحت القفل مع كل إثبات للبريد. */
export async function endPurchaseSessions(tx: ProofTx, orderId: string): Promise<void> {
  await tx.digitalAuthProof.deleteMany({
    where: { orderId, purpose: "session", consumedAt: null },
  });
}

interface ProvenRow {
  readonly orderId: string;
  /** آخر إثبات للبريد على الاشتراك، إن وُجد. */
  readonly proofs: readonly { readonly consumedAt: Date | null }[];
}

/** آخر ما فتحه صاحب البريد، وإلا فأول القائمة (الأقدم). */
export function lastOpened<Row extends ProvenRow>(rows: readonly Row[]): Row | undefined {
  const openedAt = (row: Row) => row.proofs[0]?.consumedAt?.getTime() ?? 0;
  return rows.reduce<Row | undefined>(
    (best, row) => (best === undefined || openedAt(row) > openedAt(best) ? row : best),
    undefined,
  );
}

/**
 * الاشتراك الذي يفتحه رابط البريد: آخر ما فتحه صاحب البريد وما زال ساريًا. فإن لم يفتح شيئًا بعد فالأقدم: شراء
 * لاحق ببريد مكتوب لا يتقدم على اشتراك قائم.
 */
export async function enrollmentForEmail(email: string): Promise<string | null> {
  const rows = await getDb().digitalEnrollment.findMany({
    where: { email, ...activeDigitalEnrollmentWhere(new Date()) },
    orderBy: [{ grantedAt: "asc" }, { orderId: "asc" }],
    select: {
      orderId: true,
      proofs: LAST_PROOF,
    },
  });
  return lastOpened(rows)?.orderId ?? null;
}

export interface OtherEnrollment {
  readonly orderId: string;
  readonly reference: string;
  readonly expiresAt: Date | null;
  /** شراء ينتظر الربط: تُضاف مدته إلى الاشتراك المفتوح بدل أن يُفتح وحده (القرار 180). */
  readonly addable: boolean;
}

/**
 * بقية الاشتراكات بالبريد نفسه، لجلسة أثبتت البريد وحدها: كل شراء ينتظر الربط ويزيد نهاية الحساب، قبله أو بعده ولو
 * انتهت مدته وحدها، ثم الساري الذي لا يُضاف.
 */
export async function otherEnrollments(member: {
  readonly orderId: string;
  readonly email: string;
  readonly periods: readonly DigitalPeriod[];
  readonly sessionByEmail: boolean;
}): Promise<OtherEnrollment[]> {
  const { email, periods, orderId: accountId } = member;
  if (!member.sessionByEmail) return [];
  const now = new Date();
  const orderBy = { grantedAt: "asc" } as const;
  const waiting = await getDb().digitalEnrollment.findMany({
    where: { ...awaitingLinkWhere(email), orderId: { not: accountId } },
    orderBy,
    select: { ...DIGITAL_ACCOUNT_SELECT, order: { select: { reference: true, status: true } } },
  });
  const end = digitalAccountEnd(periods, now)?.getTime() ?? 0;
  const addable = waiting.filter((row) => {
    const added = digitalAccountFacts(row).periods;
    return (digitalAccountEnd([...periods, ...added], now)?.getTime() ?? 0) > end;
  });
  const active = await getDb().digitalEnrollment.findMany({
    where: {
      email,
      orderId: { notIn: [accountId, ...addable.map(({ orderId }) => orderId)] },
      ...activeDigitalEnrollmentWhere(now),
    },
    orderBy,
    select: { orderId: true, expiresAt: true, order: { select: { reference: true } } },
  });
  const view = (canAdd: boolean) => (row: (typeof active)[number]) => ({
    orderId: row.orderId,
    reference: row.order.reference,
    expiresAt: row.expiresAt,
    addable: canAdd,
  });
  return [...addable.map(view(true)), ...active.map(view(false))];
}
