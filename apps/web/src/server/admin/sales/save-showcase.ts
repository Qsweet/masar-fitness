import "server-only";
import { createShowcaseOffer, staffActor, updateShowcaseOffer } from "@masar/db";
import { err, ok, type Result } from "@masar/domain";
import { getDb } from "../../db";
import { clubTimezone } from "../content/timezone";
import { failureOf, formFailure, type FormFailure, type FormValues } from "../field-form";
import { isUuid } from "../form";
import type { StaffContext } from "../session";
import { SHOWCASE_FIELDS } from "./showcase-form-names";
import { parseShowcase } from "./showcase-form";

/**
 * حفظ عرض الواجهة (القرار 116): التحقق كاملًا ثم الكتابة بالقفل المتفائل. يسري في الموقع من الطلب
 * التالي بلا نشر (لا تخزين يُبطَل: الصفحات العامة تقرأ القاعدة في كل طلب).
 */
export type ShowcaseSaveOutcome = Result<
  { readonly id: string; readonly created: boolean },
  FormFailure
>;

export async function saveShowcase(
  context: StaffContext,
  values: FormValues,
  now: Date,
): Promise<ShowcaseSaveOutcome> {
  const { clubId, id: staffId } = context.staff;
  const id = values[SHOWCASE_FIELDS.id] ?? "";
  if (id !== "" && !isUuid(id)) {
    return err(formFailure("staff.invalid_request"));
  }
  const parsed = await parseShowcase(clubId, values, await clubTimezone(clubId));
  if (!parsed.ok) {
    return parsed;
  }
  const input = { clubId, actor: staffActor(staffId), now, content: parsed.value };
  if (id === "") {
    const created = await createShowcaseOffer(getDb(), input);
    return created.ok ? ok({ id: created.value, created: true }) : err(failureOf(created.error));
  }
  const lockToken = values[SHOWCASE_FIELDS.lockToken] ?? "";
  const saved = await updateShowcaseOffer(getDb(), { ...input, id, lockToken });
  return saved.ok ? ok({ id, created: false }) : err(failureOf(saved.error));
}
