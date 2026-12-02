"use server";

import { cookies } from "next/headers";
import { claimPartnerOffer, readCustomerSession } from "@masar/db";
import {
  computePartnerPeriodKey,
  isMemberEligibleForPerk,
  parseSaudiMobile,
  type OfferEligibilityTier,
  type OfferQuotaPeriod,
} from "@masar/domain";
import { DEMO_MEMBER_PHONE } from "@/server/account/demo";
import { getDb } from "@/server/db";

const CUSTOMER_SESSION_COOKIE = "masar_customer_session";
const ANNUAL_MONTHS_MIN = 12;

export interface ClaimStorePerkOutcome {
  readonly ok: boolean;
  readonly code: string | null;
  readonly qrToken: string | null;
  readonly message: string;
}

function failOutcome(message: string): ClaimStorePerkOutcome {
  return { ok: false, code: null, qrToken: null, message };
}

async function resolveActiveCustomerId(): Promise<string | null> {
  const db = getDb();
  const jar = await cookies();
  const rawToken = jar.get(CUSTOMER_SESSION_COOKIE)?.value;
  if (rawToken !== undefined && rawToken.length > 0) {
    const session = await readCustomerSession(db, rawToken);
    if (session !== null) return session.customerId;
  }
  if (process.env.SITE_INDEXABLE === "true") return null;
  const parsed = parseSaudiMobile(DEMO_MEMBER_PHONE);
  if (!parsed.ok) return null;
  const demo = await db.customer.findFirst({
    where: { phoneE164: parsed.value },
    select: { id: true },
  });
  return demo?.id ?? null;
}

async function loadMemberEligibilityFlags(customerId: string) {
  const db = getDb();
  const now = new Date();
  const [membership, enrollment] = await Promise.all([
    db.membership.findFirst({
      where: { customerId, status: "active", endsOn: { gte: now } },
      select: { paidMonths: true },
    }),
    db.digitalEnrollment.findFirst({
      where: {
        order: { customerId, status: "paid" },
        OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
      },
      select: { orderId: true },
    }),
  ]);
  return {
    hasActiveClub: membership !== null,
    hasActiveAzm: enrollment !== null,
    hasAnnualClub: membership !== null && membership.paidMonths >= ANNUAL_MONTHS_MIN,
  };
}

async function executeLiveClaim(
  offerId: string,
  customerId: string,
  isArabic: boolean,
): Promise<ClaimStorePerkOutcome> {
  const db = getDb();
  const offer = await db.partnerOffer.findUnique({
    where: { id: offerId },
    select: { id: true, active: true, eligibilityTier: true, quotaPeriod: true, startsAt: true, endsAt: true },
  });
  if (offer === null) {
    return failOutcome(isArabic ? "هذا العرض غير متاح حاليًا." : "This offer is currently unavailable.");
  }
  const flags = await loadMemberEligibilityFlags(customerId);
  const check = isMemberEligibleForPerk(
    {
      active: offer.active,
      eligibilityTier: offer.eligibilityTier as OfferEligibilityTier,
      startsAt: offer.startsAt,
      endsAt: offer.endsAt,
    },
    { ...flags, alreadyClaimedInPeriod: false },
  );
  if (!check.eligible) {
    return failOutcome(
      isArabic
        ? "هذه الميزة مخصصة للأعضاء المؤهلين في الباقة المطلوبة."
        : "This perk requires an eligible active membership tier.",
    );
  }
  const periodKey = computePartnerPeriodKey(offer.quotaPeriod as OfferQuotaPeriod, new Date());
  const claimed = await claimPartnerOffer(db, { offerId: offer.id, customerId, periodKey });
  if (!claimed.ok) {
    return failOutcome(
      isArabic
        ? "نفد مخزون الأكواد لهذا العرض حاليًا — تواصل مع إدارة مسار."
        : "Codes for this offer are currently exhausted.",
    );
  }
  const msg = claimed.value.replayed
    ? isArabic
      ? "تم استرجاع قسيمتك الصادرة لهذه الفترة."
      : "Retrieved your active voucher for this period."
    : isArabic
      ? "تم إصدار قسيمتك الحصرية بنجاح!"
      : "Your exclusive perk has been issued!";
  return { ok: true, code: claimed.value.codeIssued, qrToken: claimed.value.qrToken, message: msg };
}

/** يصدر كود خصم فريد أو قسيمة QR حية للعضو المؤهل من قاعدة البيانات. */
export async function claimStorePerkAction(
  offerId: string,
  isArabic: boolean,
): Promise<ClaimStorePerkOutcome> {
  if (offerId.startsWith("showcase-")) {
    return {
      ok: true,
      code: null,
      qrToken: null,
      message: isArabic
        ? "عرض نموذجي للمعاينة — أضف عروض الشركاء من لوحة الإدارة (`/admin/partners`) لإصدار أكواد حية."
        : "Preview showcase offer — add live partners in /admin/partners to issue real vouchers.",
    };
  }
  const customerId = await resolveActiveCustomerId();
  if (customerId === null) {
    return failOutcome(
      isArabic
        ? "سجّل الدخول إلى حسابك أولًا للتحقق من عضويتك واستخراج القسيمة."
        : "Sign in to your member account first to unlock this perk.",
    );
  }
  return executeLiveClaim(offerId, customerId, isArabic);
}
