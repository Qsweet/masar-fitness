/**
 * دخول الشريك برمز PIN (EA-009). الرمز مجزَّأ بـscrypt المملَّح نفسه لكلمات مرور الموظفين؛ البصمة القديمة
 * (SHA-256 بلا ملح) ما زالت تُقبل وتُستبدل عند أول دخول ناجح. كل محاولة، ناجحة أو فاشلة، لها سطر تدقيق.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { isShortPartnerPin, normalizePartnerPin, PARTNER_PIN_MAX_LENGTH } from "@masar/domain";
import type { Db } from "../client";
import { ensureTransaction, type Tx } from "../commerce/transaction";
import { hashPassword, needsRehash, verifyAgainstDummy, verifyPassword } from "../staff/crypto";
import { UNKNOWN_PARTNER_ID, writePartnerAudit } from "./audit";
import { createPartnerSession } from "./sessions";

export interface AuthenticatedPartner {
  readonly id: string;
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
}

export interface PartnerSignInInput {
  readonly clubId: string;
  readonly slug: string;
  readonly pin: string;
  readonly ip: string;
  readonly now: Date;
  readonly sessionExpiresAt: Date;
  /** هل يبلغ حد المحاولات إن فشلت هذه؟ يُسجَّل القفل مع الفشل. */
  readonly locksOnFailure: boolean;
}

export interface PartnerSignIn {
  readonly partner: AuthenticatedPartner;
  readonly sessionId: string;
}

type Refusal = "unknown_partner" | "disabled" | "no_pin" | "bad_pin";

const PARTNER_SELECT = {
  id: true,
  slug: true,
  nameAr: true,
  nameEn: true,
  active: true,
  portalPinDigest: true,
  portalPinHash: true,
} as const;

interface StoredPartner extends AuthenticatedPartner {
  readonly active: boolean;
  readonly portalPinDigest: string | null;
  readonly portalPinHash: string | null;
}

function matchesLegacyDigest(pin: string, digest: string): boolean {
  const actual = createHash("sha256").update(pin).digest();
  const expected = Buffer.from(digest, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** التجزئة المملّحة هي الحكم متى وُجدت؛ والبصمة القديمة تُقرأ وحدها حين لا تجزئة. */
async function matchesPin(partner: StoredPartner, pin: string): Promise<boolean> {
  if (partner.portalPinHash !== null) {
    return verifyPassword(pin, partner.portalPinHash);
  }
  const matched =
    partner.portalPinDigest !== null && matchesLegacyDigest(pin, partner.portalPinDigest);
  if (!matched) {
    // زمن التحقق البطيء نفسه: لا يكشف زمن الرد أن الرمز ما زال ببصمته القديمة
    await verifyAgainstDummy(pin);
  }
  return matched;
}

/** سبب يمنع الدخول مهما كان الرمز. */
function blockedReason(partner: StoredPartner | null): Refusal | null {
  if (partner === null) return "unknown_partner";
  if (!partner.active) return "disabled";
  return partner.portalPinHash === null && partner.portalPinDigest === null ? "no_pin" : null;
}

async function refusalOf(partner: StoredPartner | null, pin: string): Promise<Refusal | null> {
  const blocked = blockedReason(partner);
  if (partner === null || blocked !== null || pin.length > PARTNER_PIN_MAX_LENGTH) {
    await verifyAgainstDummy(pin.slice(0, PARTNER_PIN_MAX_LENGTH));
    return blocked ?? "bad_pin";
  }
  return (await matchesPin(partner, pin)) ? null : "bad_pin";
}

async function recordRefusal(
  db: Db,
  input: PartnerSignInInput,
  partnerId: string | null,
  reason: Refusal,
): Promise<void> {
  const base = {
    clubId: input.clubId,
    actor: "system" as const,
    entityType: "partner" as const,
    entityId: partnerId ?? UNKNOWN_PARTNER_ID,
    at: input.now,
  };
  await ensureTransaction(db, async (tx) => {
    await writePartnerAudit(tx, {
      ...base,
      action: "partner.sign_in_failed",
      data: { ip: input.ip, reason },
    });
    if (input.locksOnFailure) {
      await writePartnerAudit(tx, {
        ...base,
        action: "partner.sign_in_locked",
        data: { ip: input.ip },
      });
    }
  });
}

/** هل بقي ما تُحقِّق منه كما هو؟ يُفحص تحت قفل الصف: رمز تغيّر أو شريك أُوقف في الأثناء لا يدخل. */
async function lockUnchanged(tx: Tx, verified: StoredPartner): Promise<boolean> {
  await tx.$queryRaw`SELECT id FROM partners WHERE id = ${verified.id}::uuid FOR UPDATE`;
  const current = await tx.partner.findUnique({
    where: { id: verified.id },
    select: { active: true, portalPinDigest: true, portalPinHash: true },
  });
  return (
    current?.active === true &&
    current.portalPinHash === verified.portalPinHash &&
    current.portalPinDigest === verified.portalPinDigest
  );
}

/** يرجع معرّف الجلسة، أو `null` إن تغيّر الصف منذ التحقق. */
async function openSession(
  db: Db,
  input: PartnerSignInInput,
  partner: StoredPartner,
  pin: string,
): Promise<string | null> {
  const outdated = partner.portalPinHash === null || needsRehash(partner.portalPinHash);
  const upgraded = outdated ? await hashPassword(pin) : null;
  return ensureTransaction(db, async (tx) => {
    if (!(await lockUnchanged(tx, partner))) {
      return null;
    }
    if (upgraded !== null) {
      await tx.partner.update({
        where: { id: partner.id },
        data: {
          portalPinHash: upgraded,
          portalPinDigest: null,
          portalPinShort: isShortPartnerPin(pin),
        },
      });
    }
    const sessionId = await createPartnerSession(tx, partner.id, input.now, input.sessionExpiresAt);
    await writePartnerAudit(tx, {
      clubId: input.clubId,
      actor: "system",
      entityType: "partner",
      entityId: partner.id,
      action: "partner.signed_in",
      data: { ip: input.ip, upgraded: upgraded !== null },
      at: input.now,
    });
    return sessionId;
  });
}

/** محاولتان: دخولان متزامنان برمز قديم، الثاني يجد الصف رُقّي فيعيد التحقق على التجزئة الجديدة. */
const SIGN_IN_TRIES = 2;

/**
 * يتحقق من الرمز ويفتح جلسة، أو يرجع `null` لأي سبب (المستدعي يعرض رسالة واحدة). حد المحاولات مسؤولية
 * المستدعي **قبل** هذه الدالة. النجاح والترقية والجلسة وسطر التدقيق معاملة واحدة.
 */
export async function signInPartner(
  db: Db,
  input: PartnerSignInInput,
): Promise<PartnerSignIn | null> {
  const pin = normalizePartnerPin(input.pin);
  const slug = input.slug.trim().toLowerCase();
  for (let attempt = 0; attempt < SIGN_IN_TRIES; attempt += 1) {
    const partner = await db.partner.findUnique({
      where: { clubId_slug: { clubId: input.clubId, slug } },
      select: PARTNER_SELECT,
    });
    const refusal = await refusalOf(partner, pin);
    if (partner === null || refusal !== null) {
      await recordRefusal(db, input, partner?.id ?? null, refusal ?? "unknown_partner");
      return null;
    }
    const sessionId = await openSession(db, input, partner, pin);
    if (sessionId !== null) {
      const { id, nameAr, nameEn } = partner;
      return { partner: { id, slug: partner.slug, nameAr, nameEn }, sessionId };
    }
  }
  return null;
}
