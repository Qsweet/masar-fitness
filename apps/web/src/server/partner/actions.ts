"use server";

import { revalidatePath } from "next/cache";
import {
  authenticatePartnerByPin,
  listPartnerRedemptions,
  readPartnerDashboardMetrics,
  redeemPartnerVoucher,
} from "@masar/db";
import { getDb } from "@/server/db";
import {
  clearPartnerSessionCookie,
  readPartnerSessionCookie,
  setPartnerSessionCookie,
} from "./session";

const HALALA_PER_SAR = 100;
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
  const session = await readPartnerSessionCookie();
  if (session === null) return null;
  try {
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

/** يسجّل دخول الشريك إلى بوابة الشركاء (`/partner`) عبر `slug` ورمز `PIN`. */
export async function signInPartnerAction(
  slug: string,
  pin: string,
  isArabic: boolean,
): Promise<PartnerSignInResult> {
  try {
    const db = getDb();
    const club = await db.club.findFirst({ select: { id: true } });
    if (club === null) {
      return {
        ok: false,
        message: isArabic ? "لا يوجد نادٍ مهيّأ بعد." : "Club is not configured.",
        data: null,
      };
    }
    const partner = await authenticatePartnerByPin(db, club.id, slug, pin);
    if (partner === null) {
      return {
        ok: false,
        message: isArabic
          ? "معرّف الشريك أو رمز PIN غير صحيح."
          : "Invalid partner slug or PIN.",
        data: null,
      };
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
    return {
      ok: false,
      message: isArabic ? "تعذّر التحقق حاليًا." : "Unable to verify partner right now.",
      data: null,
    };
  }
}

/** يخرج الشريك من بوابة الشركاء. */
export async function signOutPartnerAction(): Promise<void> {
  await clearPartnerSessionCookie();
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
    if (process.env.SITE_INDEXABLE === "true") {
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
        ? `تم تأكيد القسيمة ${rawCode} في وضع المعاينة وإضافة ${String(rounded)} ر.س.`
        : `Preview voucher ${rawCode} verified and ${String(rounded)} SAR added.`,
    };
  }
  const result = await redeemPartnerVoucher(
    getDb(),
    session.id,
    rawCode,
    rounded * HALALA_PER_SAR,
  );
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
      ? `تم تأكيد قسيمة «${result.value.offerTitleAr}» في قاعدة البيانات وتسجيل ${String(rounded)} ر.س.`
      : `Voucher redeemed in DB and ${String(rounded)} SAR recorded to your GMV.`,
  };
}
