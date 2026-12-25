"use server";

import {
  clearPartnerSignInLock,
  createAdminPartner,
  createAdminPartnerOffer,
  importPartnerOfferCodes,
  setPartnerPortalPin,
  toggleAdminPartnerActive,
  toggleAdminPartnerOfferActive,
} from "@masar/db";
import { parseNewPartnerPin, parsePartnerCodesCsv } from "@masar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES } from "@/config/admin";
import { MAX_PARTNER_CODES_BATCH } from "@/config/admin-partners";
import { getDb } from "@/server/db";
import { partnerLockCounters } from "@/server/partner/throttle";
import { failed, idField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { parseOfferForm, parsePartnerForm } from "../partners/input";

const MAX_CSV_BYTES = 512_000;
const MAX_CODES_TEXT_LENGTH = 200_000;
/** رمز خطأ القيد الفريد في Prisma: الاسم في الرابط مستعمل. */
const UNIQUE_VIOLATION = "P2002";

function revalidatePartnerPages(): void {
  revalidatePath(ADMIN_ROUTES.partners);
  revalidatePath("/ar/store");
  revalidatePath("/en/store");
  revalidatePath("/ar/partner");
  revalidatePath("/en/partner");
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error
    ? error.code === UNIQUE_VIOLATION
    : false;
}

/** ينشئ شريكًا نشطًا في متجر النادي، ثم يعود إلى القائمة. */
export async function createPartnerAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("promotions.write");
  const parsed = parsePartnerForm(formData);
  if (!parsed.ok) {
    return failed(parsed.error);
  }
  try {
    await createAdminPartner(getDb(), {
      ...parsed.value,
      clubId: staff.clubId,
      actorStaffId: staff.id,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return failed("partners.slug_taken");
    }
    throw error;
  }
  revalidatePartnerPages();
  redirect(`${ADMIN_ROUTES.partners}?done=partner_created`);
}

/** يفعّل أو يوقف شريكًا في متجر النادي. */
export async function togglePartnerStatusAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("promotions.write");
  const partnerId = idField(formData, "partnerId");
  if (partnerId === null) {
    return;
  }
  const nextActive = formData.get("nextActive") === "true";
  await toggleAdminPartnerActive(getDb(), staff.clubId, staff.id, partnerId, nextActive);
  revalidatePartnerPages();
}

/** يضع رمز دخول جديدًا للشريك ويخرج كل أجهزته. القاعدة نفسها عند الإنشاء: `parseNewPartnerPin`. */
export async function setPartnerPinAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("promotions.write");
  const raw = formData.get("portalPin");
  const pin = parseNewPartnerPin(typeof raw === "string" ? raw : "");
  if (!pin.ok) {
    return failed("partners.invalid_pin");
  }
  const partnerId = idField(formData, "partnerId");
  const change = { clubId: staff.clubId, actorStaffId: staff.id, at: new Date() };
  const changed =
    partnerId !== null &&
    (await setPartnerPortalPin(getDb(), { ...change, partnerId, pin: pin.value }));
  if (!changed) {
    return failed("partners.partner_not_found");
  }
  revalidatePartnerPages();
  redirect(`${ADMIN_ROUTES.partners}?done=partner_pin_changed`);
}

/** يفك قفل محاولات الدخول لشريك بلغ حدّه. */
export async function unlockPartnerSignInAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("promotions.write");
  const partnerId = idField(formData, "partnerId");
  if (partnerId === null) {
    return;
  }
  const change = { clubId: staff.clubId, actorStaffId: staff.id, partnerId, at: new Date() };
  await clearPartnerSignInLock(getDb(), change, partnerLockCounters);
  revalidatePath(ADMIN_ROUTES.partners);
}

/** ينشر عرضًا نشطًا تحت شريك من النادي نفسه. */
export async function createPartnerOfferAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("promotions.write");
  const parsed = parseOfferForm(formData);
  if (!parsed.ok) {
    return failed(parsed.error);
  }
  const created = await createAdminPartnerOffer(getDb(), {
    ...parsed.value,
    clubId: staff.clubId,
    actorStaffId: staff.id,
  });
  if (created === null) {
    return failed("partners.partner_not_found");
  }
  revalidatePartnerPages();
  redirect(`${ADMIN_ROUTES.partners}?done=partner_offer_created`);
}

/** يفعّل أو يوقف عرض شريك. */
export async function toggleOfferStatusAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("promotions.write");
  const offerId = idField(formData, "offerId");
  if (offerId === null) {
    return;
  }
  const nextActive = formData.get("nextActive") === "true";
  await toggleAdminPartnerOfferActive(getDb(), staff.clubId, staff.id, offerId, nextActive);
  revalidatePartnerPages();
}

async function readCodes(formData: FormData): Promise<readonly string[] | "too_large"> {
  const file = formData.get("codesFile");
  if (file instanceof File && file.size > MAX_CSV_BYTES) {
    return "too_large";
  }
  const fileText = file instanceof File && file.size > 0 ? await file.text() : "";
  const pasted = formData.get("codesText");
  const text = typeof pasted === "string" ? pasted : "";
  // النص الملصق الأطول من الحد يُرفض بسببه، لا يُسقَط بصمت فتُستورد رموز الملف وحدها
  if (text.length > MAX_CODES_TEXT_LENGTH) {
    return "too_large";
  }
  return parsePartnerCodesCsv(`${fileText}\n${text}`);
}

/** يضيف رموز خصم إلى مخزون عرض من ملف CSV أو نص ملصق، بحد للحجم والعدد. المكرر يُتجاهل. */
export async function uploadOfferCodesAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("promotions.write");
  const offerId = idField(formData, "offerId");
  if (offerId === null) {
    return failed("partners.offer_not_found");
  }
  const codes = await readCodes(formData);
  if (codes === "too_large") {
    return failed("partners.file_too_large");
  }
  if (codes.length === 0 || codes.length > MAX_PARTNER_CODES_BATCH) {
    return failed("partners.codes_out_of_range");
  }
  const imported = await importPartnerOfferCodes(getDb(), staff.clubId, staff.id, offerId, [
    ...codes,
  ]);
  if (imported === null) {
    return failed("partners.offer_not_found");
  }
  revalidatePartnerPages();
  const counts = `added=${String(imported.insertedCount)}&total=${String(imported.totalProvided)}`;
  redirect(`${ADMIN_ROUTES.partners}?done=partner_codes_imported&${counts}`);
}
