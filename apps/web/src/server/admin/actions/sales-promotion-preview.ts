"use server";

import { idField } from "../form";
import { requireStaff } from "../guard";
import { promotionValues } from "../sales/promotion-form";
import { buildPromotionPreview } from "../sales/promotion-preview";
import type { PromotionPreviewView } from "../sales/promotion-preview-view";

/** قراءة فقط: ماذا سيدفع العميل بقيم النموذج الحالية، قبل الحفظ. null = طلب غير صالح. */
export async function previewPromotionAction(
  formData: FormData,
): Promise<PromotionPreviewView | null> {
  const context = await requireStaff("promotions.write");
  const promotionId = idField(formData, "promotionId");
  return promotionId === null
    ? null
    : buildPromotionPreview(context, promotionId, promotionValues(formData), new Date());
}
