"use server";

import { cookies } from "next/headers";
import { claimPartnerOffer, readCustomerSession, type ClaimedPartnerPerk } from "@masar/db";
import {
  computePartnerPeriodKey,
  isMemberEligibleForPerk,
  parseSaudiMobile,
  type OfferEligibilityTier,
  type OfferQuotaPeriod,
} from "@masar/domain";
import { DEMO_MEMBER_PHONE } from "@/server/account/demo";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { previewShortcutsAllowed } from "@/server/preview-mode";
import { onClubHost } from "@/server/public-origin";
import { loadMemberEligibilityFlags } from "./eligibility";

const CUSTOMER_SESSION_COOKIE = "masar_customer_session";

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
  if (rawToken !== undefined && rawToken.length > 0 && (await onClubHost())) {
    const session = await readCustomerSession(db, rawToken);
    if (session !== null) return session.customerId;
  }
  // العضو التجريبي اختصار معاينة: لا هوية بلا جلسة إلا في معاينة مثبتة (يفشل مغلقًا)
  if (!previewShortcutsAllowed()) return null;
  const parsed = parseSaudiMobile(DEMO_MEMBER_PHONE);
  if (!parsed.ok) return null;
  const demo = await db.customer.findFirst({
    where: { phoneE164: parsed.value },
    select: { id: true },
  });
  return demo?.id ?? null;
}

/** رسالة صادقة لكل حال: صدرت الآن، أو استُرجعت، أو استُعملت، أو سارية لا يمكن إعادة عرض رمزها. */
function claimMessage(perk: ClaimedPartnerPerk, isArabic: boolean): string {
  if (!perk.replayed) {
    return isArabic ? "تم إصدار قسيمتك الحصرية بنجاح!" : "Your exclusive perk has been issued!";
  }
  if (perk.status !== "claimed") {
    return isArabic
      ? "استُعملت قسيمتك لهذه الفترة أو انتهت صلاحيتها."
      : "Your voucher for this period has already been used or has expired.";
  }
  if (perk.qrToken === null && perk.codeIssued === null) {
    return isArabic
      ? "صدرت قسيمتك لهذه الفترة من قبل، وما زالت صالحة بالرمز الذي حفظته. إن لم تحفظه فتواصل مع إدارة مسار."
      : "Your voucher for this period was already issued and the code you saved is still valid. If you no longer have it, contact Masar.";
  }
  return isArabic
    ? "تم استرجاع قسيمتك الصادرة لهذه الفترة."
    : "Retrieved your active voucher for this period.";
}

function claimFailureMessage(reason: string | undefined, isArabic: boolean): string {
  if (reason === "partner_offer.unavailable") {
    return isArabic ? "هذا العرض غير متاح حاليًا." : "This offer is currently unavailable.";
  }
  return isArabic
    ? "نفد مخزون الأكواد لهذا العرض حاليًا — تواصل مع إدارة مسار."
    : "Codes for this offer are currently exhausted.";
}

async function executeLiveClaim(
  offerId: string,
  customerId: string,
  isArabic: boolean,
): Promise<ClaimStorePerkOutcome> {
  const db = getDb();
  const offer = await db.partnerOffer.findUnique({
    // شريك موقوف: عرضه غير متاح ولو بقي مفعّلًا (EA-020)
    where: { id: offerId, partner: { active: true } },
    select: {
      id: true,
      active: true,
      eligibilityTier: true,
      quotaPeriod: true,
      startsAt: true,
      endsAt: true,
    },
  });
  if (offer === null) {
    return failOutcome(claimFailureMessage("partner_offer.unavailable", isArabic));
  }
  const flags = await loadMemberEligibilityFlags(db, customerId, new Date());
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
  const claimed = await claimPartnerOffer(db, {
    offerId: offer.id,
    customerId,
    periodKey,
    voucherKey: getEnv().ADMIN_SECRET_KEY,
  });
  if (!claimed.ok) {
    return failOutcome(claimFailureMessage(claimed.error.reason, isArabic));
  }
  return {
    ok: true,
    code: claimed.value.codeIssued,
    qrToken: claimed.value.qrToken,
    message: claimMessage(claimed.value, isArabic),
  };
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
