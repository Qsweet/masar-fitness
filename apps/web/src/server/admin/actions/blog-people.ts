"use server";

import { saveGenerationSettings } from "@masar/db";
import { parseWholeNumber } from "@masar/domain";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES } from "@/config/admin";
import { blogPersonPath } from "@/config/admin-blog";
import { getDb } from "../../db";
import { scheduleIndexNow } from "../../indexnow/notify";
import { withNotice } from "../blog/notice-path";
import { readPersonValues, savePerson } from "../blog/people-form";
import { failureOf, readFormValues, rejectedForm, type FieldFormState } from "../field-form";
import { requireStaff } from "../guard";

/**
 * الأشخاص (القرار 123) للمالك والمدير، وسقف خط التوليد ووتيرته (القرار 125) للمالك وحده.
 */
const NUMBER_LIMIT = 12;

export async function savePersonAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("blog.people");
  const values = readPersonValues(formData);
  const saved = await savePerson(context, values, new Date());
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  for (const article of saved.value.hidden) {
    scheduleIndexNow({ kind: "article", slug: article.slug, locales: article.locales });
  }
  const notice = saved.value.created ? "person_created" : "person_updated";
  redirect(withNotice(blogPersonPath(saved.value.id), notice));
}

export async function saveGenerationAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("blog.pipeline");
  const values = readFormValues(formData, { cap: NUMBER_LIMIT, cadence: NUMBER_LIMIT });
  const saved = await saveGenerationSettings(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    settings: {
      monthlyCapCents: parseWholeNumber(values.cap ?? "") ?? -1,
      weeklyCadence: parseWholeNumber(values.cadence ?? "") ?? 0,
    },
    now: new Date(),
  });
  if (!saved.ok) {
    return rejectedForm(values, failureOf(saved.error));
  }
  redirect(withNotice(ADMIN_ROUTES.blogGeneration, "generation_saved"));
}
