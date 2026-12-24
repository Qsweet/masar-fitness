/** إدارة دخول الشريك من اللوحة (EA-009): رمز جديد، وفك قفل المحاولات. كل عملية مدقَّقة في معاملتها. */
import { parseNewPartnerPin } from "@masar/domain";
import type { Db } from "../client";
import { ensureTransaction } from "../commerce/transaction";
import { clearRateLimits, type RateLimitKey } from "../rate-limit/counters";
import { hashPassword } from "../staff/crypto";
import { writePartnerAudit } from "./audit";
import { revokeAllPartnerSessions } from "./sessions";

/** حالة رمز البوابة كما تظهر للمدير. `legacy`: بصمة قديمة لم يدخل صاحبها بعد، وطولها غير معروف. */
export type PartnerPinState = "none" | "legacy" | "short" | "strong";

export function partnerPinState(row: {
  readonly portalPinDigest: string | null;
  readonly portalPinHash: string | null;
  readonly portalPinShort: boolean | null;
}): PartnerPinState {
  if (row.portalPinHash !== null) {
    return row.portalPinShort === true ? "short" : "strong";
  }
  return row.portalPinDigest === null ? "none" : "legacy";
}

/** تجزئة رمز جديد. الحد الأدنى يُفرض هنا أيضًا: لا مسار يكتب رمزًا قصيرًا ولو نسي المستدعي الفحص. */
export async function hashNewPartnerPin(rawPin: string): Promise<string> {
  const pin = parseNewPartnerPin(rawPin);
  if (!pin.ok) {
    throw pin.error;
  }
  return hashPassword(pin.value);
}

export interface PartnerAccessChange {
  readonly clubId: string;
  readonly actorStaffId: string;
  readonly partnerId: string;
  readonly at: Date;
}

/** يضع رمزًا جديدًا ويلغي كل جلسات الشريك. false إن لم يكن في هذا النادي. */
export async function setPartnerPortalPin(
  db: Db,
  change: PartnerAccessChange & { readonly pin: string },
): Promise<boolean> {
  const portalPinHash = await hashNewPartnerPin(change.pin);
  return ensureTransaction(db, async (tx) => {
    // التحديث يقفل صف الشريك: دخول متزامن بالرمز القديم ينتظر ثم يُرفض (lockUnchanged)
    const updated = await tx.partner.updateMany({
      where: { id: change.partnerId, clubId: change.clubId },
      data: { portalPinHash, portalPinDigest: null, portalPinShort: false },
    });
    if (updated.count === 0) {
      return false;
    }
    const revokedSessions = await revokeAllPartnerSessions(tx, change.partnerId, change.at);
    await writePartnerAudit(tx, {
      clubId: change.clubId,
      actor: `staff:${change.actorStaffId}`,
      entityType: "partner",
      entityId: change.partnerId,
      action: "partner.pin_changed",
      data: { revokedSessions },
      at: change.at,
    });
    return true;
  });
}

/**
 * يفك قفل محاولات الدخول لشريك في هذا النادي. `countersOf` تحوّل معرّفه إلى مفاتيح العدّادات: المفتاح
 * السري للبصمة عند خادم الويب لا هنا.
 */
export async function clearPartnerSignInLock(
  db: Db,
  change: PartnerAccessChange,
  countersOf: (slug: string) => readonly RateLimitKey[],
): Promise<boolean> {
  return ensureTransaction(db, async (tx) => {
    const partner = await tx.partner.findFirst({
      where: { id: change.partnerId, clubId: change.clubId },
      select: { slug: true },
    });
    if (partner === null) {
      return false;
    }
    const cleared = await clearRateLimits(tx, countersOf(partner.slug));
    await writePartnerAudit(tx, {
      clubId: change.clubId,
      actor: `staff:${change.actorStaffId}`,
      entityType: "partner",
      entityId: change.partnerId,
      action: "partner.sign_in_unlocked",
      data: { cleared },
      at: change.at,
    });
    return true;
  });
}
