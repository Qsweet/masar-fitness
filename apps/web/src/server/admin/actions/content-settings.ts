"use server";

import { redirect } from "next/navigation";
import { contentSettingPath } from "@/config/admin";
import { saveSetting } from "../content/save-setting";
import { rejectedForm, type FieldFormState } from "../field-form";
import { textField } from "../form";
import { requireStaff } from "../guard";

const ID_INPUT_LENGTH = 60;
const TOKEN_INPUT_LENGTH = 40;
/**
 * أطول حقل فقرات قسم قانوني (4000 محرف). السقف أعلى بكثير: من لصق العقد كله في قسم واحد يعود إليه نصه
 * بخطأ «أطول من الحد»؛ وما فوق السقف يُعامل فارغًا.
 */
const VALUE_INPUT_LENGTH = 100_000;
/** أكبر نموذج: 30 قسمًا قانونيًا بأربعة حقول، وأقل؛ الطلب الأكبر مصنوع لا من النموذج. */
const MAX_FIELDS = 600;
const CONTROL_FIELDS: readonly string[] = ["id", "lockToken", "revert", "intent"];

/** حقول الإعداد النصية كما أُرسلت (بلا حقول التحكم ولا حقول Next الداخلية). */
function settingValues(formData: FormData): Record<string, string> {
  const entries = [...formData.entries()]
    .filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === "string" &&
        !entry[0].startsWith("$") &&
        !CONTROL_FIELDS.includes(entry[0]),
    )
    .slice(0, MAX_FIELDS)
    .map(([name, value]): [string, string] => [
      name,
      value.length <= VALUE_INPUT_LENGTH ? value : "",
    ]);
  return Object.fromEntries(entries);
}

/**
 * حفظ إعداد منظَّم في المسودة، أو إعادته إلى الافتراضي (زر `revert`). لا يغيّر الموقع: النشر خطوة مستقلة
 * لمن يملك `content.publish`. صلاحية الحقائق تُفحص في `saveSetting` بحسب الإعداد.
 */
export async function saveSettingAction(
  previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("content.write");
  const values = settingValues(formData);
  const revert = formData.get("revert") !== null;
  const outcome = await saveSetting(
    context,
    {
      id: textField(formData, "id", ID_INPUT_LENGTH),
      values,
      lockToken: textField(formData, "lockToken", TOKEN_INPUT_LENGTH),
      revert,
    },
    new Date(),
  );
  if (!outcome.ok) {
    return rejectedForm(revert ? previous.values : values, outcome.failure);
  }
  const done = revert ? "content_setting_reverted" : "content_draft_saved";
  redirect(`${contentSettingPath(outcome.id)}?done=${done}`);
}
