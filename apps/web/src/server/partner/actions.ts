"use server";

import { RIYAL_SIGN } from "@/i18n/format";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import {
  listPartnerRedemptions,
  readPartnerDashboardMetrics,
  redeemPartnerVoucher,
  signInPartner,
} from "@masar/db";
import { PARTNER_SESSION_MAX_AGE_SECONDS } from "@masar/domain";
import { getDb } from "@/server/db";
import { clientIp } from "../http/client-ip";
import { previewShortcutsAllowed } from "../preview-mode";
import { releaseLimits } from "../rate-limit/shared";
import {
  endPartnerSession,
  partnerSessionsAvailable,
  readPartnerSessionCookie,
  setPartnerSessionCookie,
} from "./session";
import type { PartnerSession } from "./session-token";
import { reachesPartnerLock, reservePartnerPinAttempt } from "./throttle";

const HALALA_PER_SAR = 100;
const MS_PER_SECOND = 1_000;
const ISO_DATETIME_SLICE_LEN = 16;

export interface PartnerPortalLogView {
  readonly id: string;
  readonly code: string;
  readonly offerTitle: string;
  readonly billSar: number;
  readonly time: string;
}

export interface PartnerPortalLiveData {
  readonly partnerName: string;
  readonly partnerSlug: string;
  readonly visits: number;
  readonly gmvSar: number;
  readonly activeOffers: number;
  readonly logs: readonly PartnerPortalLogView[];
}

export async function loadPartnerPortalData(
  isArabic: boolean,
): Promise<PartnerPortalLiveData | null> {
  try {
    const session = await readPartnerSessionCookie();
    if (session === null) return null;
    const db = getDb();
    const [metrics, rows] = await Promise.all([
      readPartnerDashboardMetrics(db, session.id),
      listPartnerRedemptions(db, session.id),
    ]);
    return {
      partnerName: isArabic ? session.nameAr : session.nameEn,
      partnerSlug: session.slug,
      visits: metrics.redeemedCount,
      gmvSar: Math.round(metrics.reportedGmvMinor / HALALA_PER_SAR),
      activeOffers: metrics.activeOffersCount,
      logs: rows.map((row) => ({
        id: row.id,
        code: row.codeIssued ?? "QR-VOUCHER",
        offerTitle: isArabic ? row.offerTitleAr : row.offerTitleEn,
        billSar: Math.round(row.reportedOrderMinor / HALALA_PER_SAR),
        time: row.redeemedAt.toISOString().slice(0, ISO_DATETIME_SLICE_LEN).replace("T", " "),
      })),
    };
  } catch {
    return null;
  }
}

export interface PartnerSignInResult {
  readonly ok: boolean;
  readonly message: string;
  readonly data: PartnerPortalLiveData | null;
}

/** نصوص رفض الدخول باللغتين (مؤقتًا هنا كسائر نصوص هذا الملف). */
const SIGN_IN_REFUSALS = {
  unavailable: { ar: "تعذّر التحقق حاليًا.", en: "Unable to verify partner right now." },
  throttled: {
    ar: "محاولات كثيرة. انتظر قليلًا ثم حاول من جديد.",
    en: "Too many attempts. Please wait a while and try again.",
  },
  noClub: { ar: "لا يوجد نادٍ مهيّأ بعد.", en: "Club is not configured." },
  invalid: { ar: "معرّف الشريك أو رمز PIN غير صحيح.", en: "Invalid partner slug or PIN." },
} as const;
type SignInRefusal = keyof typeof SIGN_IN_REFUSALS;

/**
 * يتحقق من هوية الشريك ويفتح جلسته أو يرجع سبب الرفض. الترتيب مقصود: بلا مفتاح توقيع حقيقي لا يُفحص
 * أي رمز، ثم تُحجز محاولة على العنوان والمعرّف، ثم يُفحص الرمز. المحاولة الناجحة تُرد فلا يستهلك شريك
 * يدخل كثيرًا حدّ نفسه، والفاشلة تبقى.
 */
async function identifyPartner(slug: string, pin: string): Promise<PartnerSession | SignInRefusal> {
  if (!partnerSessionsAvailable()) {
    return "unavailable";
  }
  const ip = clientIp((await headers()).get("x-forwarded-for"));
  const reserved = await reservePartnerPinAttempt(ip, slug);
  if (!reserved.allowed) {
    return reserved.scope === null ? "unavailable" : "throttled";
  }
  const db = getDb();
  const club = await db.club.findFirst({ select: { id: true } });
  if (club === null) {
    return "noClub";
  }
  const now = new Date();
  const signedIn = await signInPartner(db, {
    clubId: club.id,
    slug,
    pin,
    ip,
    now,
    sessionExpiresAt: new Date(now.getTime() + PARTNER_SESSION_MAX_AGE_SECONDS * MS_PER_SECOND),
    locksOnFailure: reachesPartnerLock(reserved),
  });
  if (signedIn === null) {
    return "invalid";
  }
  await releaseLimits(reserved.leases);
  return { ...signedIn.partner, sessionId: signedIn.sessionId };
}

/** يسجّل دخول الشريك إلى بوابة الشركاء (`/partner`) عبر `slug` ورمز `PIN`. */
export async function signInPartnerAction(
  slug: string,
  pin: string,
  isArabic: boolean,
): Promise<PartnerSignInResult> {
  const refused = (reason: SignInRefusal): PartnerSignInResult => ({
    ok: false,
    message: SIGN_IN_REFUSALS[reason][isArabic ? "ar" : "en"],
    data: null,
  });
  try {
    const partner = await identifyPartner(slug, pin);
    if (typeof partner === "string") {
      return refused(partner);
    }
    await setPartnerSessionCookie(partner);
    revalidatePath("/ar/partner");
    revalidatePath("/en/partner");
    const data = await loadPartnerPortalData(isArabic);
    return {
      ok: true,
      message: isArabic ? `مرحبًا، ${partner.nameAr}` : `Welcome, ${partner.nameEn}`,
      data,
    };
  } catch {
    return refused("unavailable");
  }
}

/** يخرج الشريك من بوابة الشركاء. */
export async function signOutPartnerAction(): Promise<void> {
  await endPartnerSession();
  revalidatePath("/ar/partner");
  revalidatePath("/en/partner");
}

export interface VerifyVoucherOutcome {
  readonly ok: boolean;
  readonly mode: "live" | "preview";
  readonly offerTitle: string;
  readonly message: string;
}

/** يستهلك قسيمة QR الحقيقية للشريك المسجّل أو يشغّل التحقق التفاعلي في وضع المعاينة. */
export async function verifyPartnerVoucherAction(
  rawCode: string,
  billSar: number,
  isArabic: boolean,
): Promise<VerifyVoucherOutcome> {
  const session = await readPartnerSessionCookie();
  const rounded = Math.max(0, Math.round(billSar));
  if (session === null) {
    // المعاينة التفاعلية تُفتح بدليل صريح على بيئة غير حقيقية فقط (يفشل مغلقًا)
    if (!previewShortcutsAllowed()) {
      return {
        ok: false,
        mode: "live",
        offerTitle: "",
        message: isArabic
          ? "يرجى تسجيل الدخول بحساب الشريك (PIN) أولًا للتحقق من القسائم."
          : "Please sign in with your partner PIN first to verify vouchers.",
      };
    }
    return {
      ok: true,
      mode: "preview",
      offerTitle: isArabic ? "استفادة مؤكدة (معاينة تفاعلية)" : "Verified Redemption (Preview)",
      message: isArabic
        ? `تم تأكيد القسيمة ${rawCode} في وضع المعاينة وإضافة ${String(rounded)}\u00a0${RIYAL_SIGN}.`
        : `Preview voucher ${rawCode} verified and ${RIYAL_SIGN}\u00a0${String(rounded)} added.`,
    };
  }
  const result = await redeemPartnerVoucher(getDb(), session.id, rawCode, rounded * HALALA_PER_SAR);
  if (!result.ok) {
    return {
      ok: false,
      mode: "live",
      offerTitle: "",
      message: isArabic
        ? "القسيمة غير صالحة لهذا الشريك أو تم استخدامها مسبقًا."
        : "Voucher is invalid for this partner or has already been redeemed.",
    };
  }
  revalidatePath("/ar/partner");
  revalidatePath("/en/partner");
  return {
    ok: true,
    mode: "live",
    offerTitle: result.value.offerTitleAr,
    message: isArabic
      ? `تم تأكيد قسيمة «${result.value.offerTitleAr}» في قاعدة البيانات وتسجيل ${String(rounded)}\u00a0${RIYAL_SIGN}.`
      : `Voucher redeemed in DB and ${RIYAL_SIGN}\u00a0${String(rounded)} recorded to your GMV.`,
  };
}
