"use server";

import { redirect } from "next/navigation";
import { showcaseOfferPath } from "@/config/admin";
import { rejectedForm, type FieldFormState } from "../field-form";
import { requireStaff } from "../guard";
import { saveShowcase } from "../sales/save-showcase";
import { readShowcaseValues } from "../sales/showcase-form";

/** إنشاء عرض واجهة أو حفظ تعديله برمز قفله؛ يعود إلى صفحته بتنبيه النجاح. */
export async function saveShowcaseAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("promotions.write");
  const values = readShowcaseValues(formData);
  const saved = await saveShowcase(context, values, new Date());
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  const notice = saved.value.created ? "showcase_offer_created" : "showcase_offer_updated";
  redirect(`${showcaseOfferPath(saved.value.id)}?done=${notice}`);
}
