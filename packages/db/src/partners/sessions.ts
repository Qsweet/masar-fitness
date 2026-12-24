/** جلسات بوابة الشريك في القاعدة (EA-009): الكوكي وحده لا يكفي، وكل قراءة تعيد فحص الجلسة والشريك. */
import type { Db } from "../client";
import type { Tx } from "../commerce/transaction";

/** ينشئ جلسة ويحذف جلسات الشريك المنتهية، فلا يكبر الجدول. */
export async function createPartnerSession(
  tx: Tx,
  partnerId: string,
  now: Date,
  expiresAt: Date,
): Promise<string> {
  await tx.partnerSession.deleteMany({ where: { partnerId, expiresAt: { lte: now } } });
  const row = await tx.partnerSession.create({
    data: { partnerId, expiresAt, createdAt: now },
    select: { id: true },
  });
  return row.id;
}

/** هل الجلسة قائمة (غير ملغاة ولا منتهية) وشريكها ما زال مفعّلًا؟ */
export async function isPartnerSessionLive(
  db: Db,
  sessionId: string,
  partnerId: string,
  now: Date,
): Promise<boolean> {
  const row = await db.partnerSession.findFirst({
    where: {
      id: sessionId,
      partnerId,
      revokedAt: null,
      expiresAt: { gt: now },
      partner: { active: true },
    },
    select: { id: true },
  });
  return row !== null;
}

/** خروج: تُلغى هذه الجلسة وحدها، فنسخة من الكوكي لا تعمل بعدها. */
export async function revokePartnerSession(db: Db, sessionId: string, now: Date): Promise<void> {
  await db.partnerSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: now },
  });
}

/** تغيير الرمز أو إيقاف الشريك: تُلغى كل جلساته. */
export async function revokeAllPartnerSessions(
  tx: Tx,
  partnerId: string,
  now: Date,
): Promise<number> {
  const revoked = await tx.partnerSession.updateMany({
    where: { partnerId, revokedAt: null },
    data: { revokedAt: now },
  });
  return revoked.count;
}
