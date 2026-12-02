"use server";

import { revalidatePath } from "next/cache";
import {
  createAdminPartner,
  createAdminPartnerOffer,
  importPartnerOfferCodes,
  toggleAdminPartnerActive,
  toggleAdminPartnerOfferActive,
  type CreateAdminPartnerInput,
  type CreateAdminPartnerOfferInput,
} from "@masar/db";
import {
  OFFER_BENEFIT_KINDS,
  OFFER_ELIGIBILITY_TIERS,
  OFFER_QUOTA_PERIODS,
  OFFER_REDEMPTION_MODES,
  PARTNER_CATEGORIES,
  parsePartnerCodesCsv,
} from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";

const MAX_COMMISSION_BPS = 10_000;
const MIN_LABEL_LEN = 2;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function readField(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

function revalidatePartnerPages(): void {
  revalidatePath(ADMIN_ROUTES.partners);
  revalidatePath("/ar/store");
  revalidatePath("/en/store");
  revalidatePath("/ar/partner");
  revalidatePath("/en/partner");
}

export interface PartnerActionFeedback {
  readonly ok: boolean;
  readonly message: string;
}

function readFieldOr(formData: FormData, key: string, fallback: string): string {
  const value = readField(formData, key);
  return value.length > 0 ? value : fallback;
}

function readOptionalField(formData: FormData, key: string): string | null {
  const value = readField(formData, key);
  return value.length > 0 ? value : null;
}

function parseCommissionBps(raw: string): number {
  const parsed = Number(raw);
  const valid = Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_COMMISSION_BPS;
  return valid ? Math.round(parsed) : 0;
}

function parsePartnerForm(clubId: string, formData: FormData): CreateAdminPartnerInput | null {
  const slug = readField(formData, "slug").toLowerCase();
  const nameAr = readField(formData, "nameAr");
  const category = readField(formData, "category");
  if (!SLUG_PATTERN.test(slug) || nameAr.length < MIN_LABEL_LEN || !isOneOf(PARTNER_CATEGORIES, category)) {
    return null;
  }
  return {
    clubId,
    slug,
    nameAr,
    nameEn: readFieldOr(formData, "nameEn", nameAr),
    category,
    cityAr: readFieldOr(formData, "cityAr", "الرياض"),
    cityEn: readFieldOr(formData, "cityEn", "Riyadh"),
    websiteUrl: readOptionalField(formData, "websiteUrl"),
    commissionBps: parseCommissionBps(readFieldOr(formData, "commissionBps", "0")),
    portalPin: readOptionalField(formData, "portalPin"),
  };
}

/** ينشئ شريكًا سعوديًا جديدًا في متجر مسار من لوحة الإدارة (`/admin/partners`). */
export async function createPartnerAction(formData: FormData): Promise<PartnerActionFeedback> {
  const { staff } = await requireStaff("promotions.write");
  const input = parsePartnerForm(staff.clubId, formData);
  if (input === null) {
    return {
      ok: false,
      message: "تحقق من المعرّف الإنجليزي (slug مثل healthy-bowl) واسم الشريك والتصنيف.",
    };
  }
  try {
    await createAdminPartner(getDb(), input);
    revalidatePartnerPages();
    return { ok: true, message: `تمت إضافة الشريك «${input.nameAr}» بنجاح.` };
  } catch {
    return { ok: false, message: "تعذّر الحفظ — قد يكون المعرّف (slug) مستخدمًا مسبقًا." };
  }
}

/** يفعّل أو يوقف شريكًا في متجر مسار. */
export async function togglePartnerStatusAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("promotions.write");
  const partnerId = readField(formData, "partnerId");
  const nextActive = readField(formData, "nextActive") === "true";
  if (partnerId.length === 0) return;
  await toggleAdminPartnerActive(getDb(), staff.clubId, partnerId, nextActive);
  revalidatePartnerPages();
}

function parseOfferForm(clubId: string, formData: FormData): CreateAdminPartnerOfferInput | null {
  const partnerId = readField(formData, "partnerId");
  const titleAr = readField(formData, "titleAr");
  const benefitLabelAr = readField(formData, "benefitLabelAr");
  const benefitKind = readField(formData, "benefitKind");
  const redemptionMode = readField(formData, "redemptionMode");
  const eligibilityTier = readField(formData, "eligibilityTier");
  const quotaPeriod = readField(formData, "quotaPeriod");
  const hasStrings =
    partnerId.length > 0 && titleAr.length >= MIN_LABEL_LEN && benefitLabelAr.length >= MIN_LABEL_LEN;
  if (
    !hasStrings ||
    !isOneOf(OFFER_BENEFIT_KINDS, benefitKind) ||
    !isOneOf(OFFER_REDEMPTION_MODES, redemptionMode) ||
    !isOneOf(OFFER_ELIGIBILITY_TIERS, eligibilityTier) ||
    !isOneOf(OFFER_QUOTA_PERIODS, quotaPeriod)
  ) {
    return null;
  }
  const subtitleAr = readFieldOr(formData, "subtitleAr", titleAr);
  return {
    clubId,
    partnerId,
    titleAr,
    titleEn: readFieldOr(formData, "titleEn", titleAr),
    subtitleAr,
    subtitleEn: readFieldOr(formData, "subtitleEn", subtitleAr),
    benefitKind,
    benefitLabelAr,
    benefitLabelEn: readFieldOr(formData, "benefitLabelEn", benefitLabelAr),
    redemptionMode,
    sharedCode: readOptionalField(formData, "sharedCode"),
    eligibilityTier,
    quotaPeriod,
  };
}

/** ينشئ عرضًا أو قسيمة جديدة تحت شريك موجود. */
export async function createPartnerOfferAction(formData: FormData): Promise<PartnerActionFeedback> {
  const { staff } = await requireStaff("promotions.write");
  const input = parseOfferForm(staff.clubId, formData);
  if (input === null) {
    return { ok: false, message: "أكمل بيانات العرض المطلوبة (الشريك، العنوان، الشارة، والنوع)." };
  }
  const created = await createAdminPartnerOffer(getDb(), input);
  if (created === null) {
    return { ok: false, message: "الشريك المحدد غير موجود ضمن هذا النادي." };
  }
  revalidatePartnerPages();
  return { ok: true, message: `تم نشر العرض «${input.titleAr}» بنجاح في متجر مسار.` };
}

/** يفعّل أو يوقف عرض شريك. */
export async function toggleOfferStatusAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("promotions.write");
  const offerId = readField(formData, "offerId");
  const nextActive = readField(formData, "nextActive") === "true";
  if (offerId.length === 0) return;
  await toggleAdminPartnerOfferActive(getDb(), staff.clubId, offerId, nextActive);
  revalidatePartnerPages();
}

/** يستورد دفعة أكواد خصم فريدة من ملف CSV أو لصق مباشر إلى مخزون العرض. */
export async function uploadOfferCodesAction(formData: FormData): Promise<PartnerActionFeedback> {
  const { staff } = await requireStaff("promotions.write");
  const offerId = readField(formData, "offerId");
  const pasted = readField(formData, "codesText");
  const fileEntry = formData.get("codesFile");
  const fileText = fileEntry instanceof File && fileEntry.size > 0 ? await fileEntry.text() : "";
  const codes = parsePartnerCodesCsv(`${fileText}\n${pasted}`);
  if (offerId.length === 0 || codes.length === 0) {
    return { ok: false, message: "اختر العرض وأدخل كودًا واحدًا صالحًا على الأقل (أو ارفع ملف CSV)." };
  }
  const res = await importPartnerOfferCodes(getDb(), staff.clubId, offerId, codes);
  if (res === null) {
    return { ok: false, message: "العرض غير موجود." };
  }
  revalidatePartnerPages();
  return {
    ok: true,
    message: `تم استيراد ${String(res.insertedCount)} كود جديد بنجاح (من أصل ${String(res.totalProvided)}).`,
  };
}
