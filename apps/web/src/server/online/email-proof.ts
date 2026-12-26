import "server-only";
import { activeDigitalEnrollmentWhere } from "@masar/db";
import { getDb } from "../db";

/**
 * إثبات البريد (القرار 180، الدفعة 1). كوكي الشراء يثبت الدفع لا البريد: البريد يكتبه المشتري. والبريد يثبته
 * استهلاك رابط أُرسل إليه، ودليله صف `claim` مستهلك على الاشتراك. لذلك لا يُكتب `consumed_at` على رابط لغير هذا:
 * الرابط الملغى تُقدَّم نهايته، ورابط العبور من مضيف النادي يُحذف عند استعماله.
 *
 * على صف الجلسة `consumed_at` معناه «فُتحت بالبريد»؛ والفارغ جلسة من كوكي الشراء تنتهي حين يثبت البريد.
 */
export type ProofTx = Parameters<Parameters<ReturnType<typeof getDb>["$transaction"]>[0]>[0];

const EMAIL_PROOF = { purpose: "claim", consumedAt: { not: null } } as const;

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

/** هل فتح صاحب البريد هذا الاشتراك برابط وصله؟ بعدها لا يفتحه كوكي الشراء. */
export async function openedByEmail(
  client: Pick<ProofTx, "digitalAuthProof">,
  orderId: string,
): Promise<boolean> {
  const proof = await client.digitalAuthProof.findFirst({
    where: { orderId, ...EMAIL_PROOF },
    select: { digest: true },
  });
  return proof !== null;
}

/** ينهي جلسات كوكي الشراء على الاشتراك. تُستدعى تحت القفل مع كل إثبات للبريد. */
export async function endPurchaseSessions(tx: ProofTx, orderId: string): Promise<void> {
  await tx.digitalAuthProof.deleteMany({
    where: { orderId, purpose: "session", consumedAt: null },
  });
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
      proofs: {
        where: EMAIL_PROOF,
        orderBy: { consumedAt: "desc" },
        take: 1,
        select: { consumedAt: true },
      },
    },
  });
  const openedAt = (row: (typeof rows)[number]) => row.proofs[0]?.consumedAt?.getTime() ?? 0;
  const [first, ...rest] = rows;
  if (first === undefined) return null;
  return rest.reduce((best, row) => (openedAt(row) > openedAt(best) ? row : best), first).orderId;
}

export interface OtherEnrollment {
  readonly orderId: string;
  readonly reference: string;
  readonly expiresAt: Date | null;
}

/** بقية الاشتراكات السارية بالبريد نفسه، لجلسة أثبتت البريد وحدها. */
export async function otherEnrollments(member: {
  readonly orderId: string;
  readonly email: string;
  readonly sessionByEmail: boolean;
}): Promise<OtherEnrollment[]> {
  if (!member.sessionByEmail) return [];
  const rows = await getDb().digitalEnrollment.findMany({
    where: {
      email: member.email,
      orderId: { not: member.orderId },
      ...activeDigitalEnrollmentWhere(new Date()),
    },
    orderBy: { grantedAt: "asc" },
    select: { orderId: true, expiresAt: true, order: { select: { reference: true } } },
  });
  return rows.map(({ orderId, expiresAt, order }) => ({
    orderId,
    expiresAt,
    reference: order.reference,
  }));
}
