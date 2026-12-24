"use server";

import { revalidatePath } from "next/cache";
import {
  clearPartnerSignInLock,
  createAdminPartner,
  createAdminPartnerOffer,
  importPartnerOfferCodes,
  setPartnerPortalPin,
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
  PARTNER_PIN_MAX_LENGTH,
  PARTNER_PIN_MIN_LENGTH,
  parseNewPartnerPin,
  parsePartnerCodesCsv,
} from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";
import { requireStaff } from "@/server/admin/guard";
import { getDb } from "@/server/db";
import { partnerLockCounters } from "@/server/partner/throttle";

const MAX_COMMISSION_BPS = 10_000;
const MIN_LABEL_LEN = 2;
const MAX_CSV_BYTES = 512_000;
const MAX_CODES_BATCH = 5_000;
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readField(formData: FormData, key: string): string {
  const val = formData.get(key);
  return typeof val === "string" ? val.trim() : "";
}

function readFieldOr(formData: FormData, key: string, fallback: string): string {
  const value = readField(formData, key);
  return value.length > 0 ? value : fallback;
}

function readOptionalField(formData: FormData, key: string): string | null {
  const value = readField(formData, key);
  return value.length > 0 ? value : null;
}

function readSafeHttpsUrl(formData: FormData, key: string): string | null {
  const raw = readField(formData, key);
  if (raw.length === 0) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function isOneOf<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

function parseCommissionBps(raw: string): number {
  const parsed = Number(raw);
  const valid = Number.isFinite(parsed) && parsed >= 0 && parsed <= MAX_COMMISSION_BPS;
  return valid ? Math.round(parsed) : 0;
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

const PIN_RULE_MESSAGE = `رمز بوابة الشريك من ${String(PARTNER_PIN_MIN_LENGTH)} إلى ${String(PARTNER_PIN_MAX_LENGTH)} خانة، بلا تكرار ولا تتابع مثل 12345678. لم يُحفظ شيء.`;

function parsePartnerForm(
  clubId: string,
  actorStaffId: string,
  formData: FormData,
): CreateAdminPartnerInput | null {
  const slug = readField(formData, "slug").toLowerCase();
  const nameAr = readField(formData, "nameAr");
  const category = readField(formData, "category");
  if (
    !SLUG_PATTERN.test(slug) ||
    nameAr.length < MIN_LABEL_LEN ||
    !isOneOf(PARTNER_CATEGORIES, category)
  ) {
    return null;
  }
  return {
    clubId,
    actorStaffId,
    slug,
    nameAr,
    nameEn: readFieldOr(formData, "nameEn", nameAr),
    category,
    cityAr: readFieldOr(formData, "cityAr", "الرياض"),
    cityEn: readFieldOr(formData, "cityEn", "Riyadh"),
    websiteUrl: readSafeHttpsUrl(formData, "websiteUrl"),
    commissionBps: parseCommissionBps(readFieldOr(formData, "commissionBps", "0")),
    portalPin: readOptionalField(formData, "portalPin"),
  };
}

/** ينشئ شريكًا سعوديًا جديدًا في متجر مسار من لوحة الإدارة (`/admin/partners`). */
export async function createPartnerAction(formData: FormData): Promise<PartnerActionFeedback> {
  const { staff } = await requireStaff("promotions.write");
  const input = parsePartnerForm(staff.clubId, staff.id, formData);
  if (input === null) {
    return {
      ok: false,
      message: "تحقق من المعرّف الإنجليزي (slug مثل healthy-bowl) واسم الشريك والتصنيف.",
    };
  }
  // الرمز اختياري عند الإنشاء؛ متى كُتب فُرض حده الأدنى
  if (typeof input.portalPin === "string" && !parseNewPartnerPin(input.portalPin).ok) {
    return { ok: false, message: PIN_RULE_MESSAGE };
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
  if (!UUID_PATTERN.test(partnerId)) return;
  await toggleAdminPartnerActive(getDb(), staff.clubId, staff.id, partnerId, nextActive);
  revalidatePartnerPages();
}

/** يضع رمز دخول جديدًا للشريك ويخرج كل أجهزته. */
export async function setPartnerPinAction(formData: FormData): Promise<PartnerActionFeedback> {
  const { staff } = await requireStaff("promotions.write");
  const partnerId = readField(formData, "partnerId");
  const pin = parseNewPartnerPin(readField(formData, "portalPin"));
  if (!pin.ok) {
    return { ok: false, message: PIN_RULE_MESSAGE };
  }
  const change = { clubId: staff.clubId, actorStaffId: staff.id, partnerId, at: new Date() };
  const changed =
    UUID_PATTERN.test(partnerId) &&
    (await setPartnerPortalPin(getDb(), { ...change, pin: pin.value }));
  if (!changed) {
    return { ok: false, message: "الشريك المحدد غير موجود ضمن هذا النادي." };
  }
  revalidatePartnerPages();
  return { ok: true, message: "حُفظ الرمز الجديد، وخرجت كل أجهزة الشريك. سلّمه الرمز بنفسك." };
}

/** يفك قفل محاولات الدخول لشريك بلغ حدّه. */
export async function unlockPartnerSignInAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("promotions.write");
  const partnerId = readField(formData, "partnerId");
  if (!UUID_PATTERN.test(partnerId)) return;
  const change = { clubId: staff.clubId, actorStaffId: staff.id, partnerId, at: new Date() };
  await clearPartnerSignInLock(getDb(), change, partnerLockCounters);
  revalidatePath(ADMIN_ROUTES.partners);
}

function parseOfferForm(
  clubId: string,
  actorStaffId: string,
  formData: FormData,
): CreateAdminPartnerOfferInput | null {
  const partnerId = readField(formData, "partnerId");
  const titleAr = readField(formData, "titleAr");
  const benefitLabelAr = readField(formData, "benefitLabelAr");
  const benefitKind = readField(formData, "benefitKind");
  const redemptionMode = readField(formData, "redemptionMode");
  const eligibilityTier = readField(formData, "eligibilityTier");
  const quotaPeriod = readField(formData, "quotaPeriod");
  const hasStrings =
    UUID_PATTERN.test(partnerId) &&
    titleAr.length >= MIN_LABEL_LEN &&
    benefitLabelAr.length >= MIN_LABEL_LEN;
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
    actorStaffId,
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
  const input = parseOfferForm(staff.clubId, staff.id, formData);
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
  if (!UUID_PATTERN.test(offerId)) return;
  await toggleAdminPartnerOfferActive(getDb(), staff.clubId, staff.id, offerId, nextActive);
  revalidatePartnerPages();
}

/** يستورد دفعة أكواد خصم فريدة من ملف CSV أو لصق مباشر بحد أمان للحجم والعدد. */
export async function uploadOfferCodesAction(formData: FormData): Promise<PartnerActionFeedback> {
  const { staff } = await requireStaff("promotions.write");
  const offerId = readField(formData, "offerId");
  if (!UUID_PATTERN.test(offerId)) {
    return { ok: false, message: "معرّف العرض غير صالح." };
  }
  const fileEntry = formData.get("codesFile");
  if (fileEntry instanceof File && fileEntry.size > MAX_CSV_BYTES) {
    return { ok: false, message: "حجم الملف يتجاوز الحد المسموح (512 كيلوبايت)." };
  }
  const fileText = fileEntry instanceof File && fileEntry.size > 0 ? await fileEntry.text() : "";
  const codes = parsePartnerCodesCsv(`${fileText}\n${readField(formData, "codesText")}`);
  if (codes.length === 0 || codes.length > MAX_CODES_BATCH) {
    return {
      ok: false,
      message: `أدخل بين كود واحد و${String(MAX_CODES_BATCH)} كود صالح في الدفعة الواحدة.`,
    };
  }
  const res = await importPartnerOfferCodes(getDb(), staff.clubId, staff.id, offerId, codes);
  if (res === null) return { ok: false, message: "العرض غير موجود." };
  revalidatePartnerPages();
  return {
    ok: true,
    message: `تم استيراد ${String(res.insertedCount)} كود جديد بنجاح (من أصل ${String(res.totalProvided)}).`,
  };
}
