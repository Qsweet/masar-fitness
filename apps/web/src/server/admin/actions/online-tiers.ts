"use server";

import { createDigitalTier, staffActor } from "@masar/db";
import { validateDigitalTier } from "@masar/domain";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES, planPath } from "@/config/admin";
import { getDb } from "@/server/db";
import { isUuid } from "../form";
import { requireStaff } from "../guard";

const FIELD_MAX = 300;

function read(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.slice(0, FIELD_MAX) : "";
}

function fail(code: string): never {
  redirect(`${ADMIN_ROUTES.onlinePrograms}?error=${code}`);
}

/**
 * مدة جديدة ليلا ستارت (القرار 174): منتج مسودة ينسخ محتوى عرض قائم وشروطه. النادي والفاعل من الجلسة،
 * والتحقق في المجال، والكتابة والتدقيق في `@masar/db`. بعد الإنشاء صفحة المنتج، ومنها النشر.
 */
export async function createDigitalTierAction(formData: FormData): Promise<void> {
  const { staff } = await requireStaff("catalog.write");
  const productId = read(formData, "productId");
  const sourceVersionId = read(formData, "sourceVersionId");
  const tier = validateDigitalTier({
    slug: read(formData, "slug"),
    nameAr: read(formData, "nameAr"),
    nameEn: read(formData, "nameEn"),
    summaryAr: read(formData, "summaryAr"),
    summaryEn: read(formData, "summaryEn"),
    sortOrder: read(formData, "sortOrder") || "0",
    price: read(formData, "price"),
    accessDays: read(formData, "accessDays"),
  });
  if (!tier.ok || !isUuid(productId) || !isUuid(sourceVersionId)) {
    fail("tier_invalid");
  }
  const created = await createDigitalTier(getDb(), {
    productId,
    clubId: staff.clubId,
    sourceVersionId,
    tier: tier.value,
    staffId: staff.id,
    actor: staffActor(staff.id),
    now: new Date(),
  });
  if (!created.ok) {
    fail(created.error.reason === "catalog.slug_taken" ? "slug_taken" : "not_found");
  }
  revalidatePath(ADMIN_ROUTES.onlinePrograms);
  redirect(planPath(created.value.productId));
}
