"use server";

import { getServicePackage } from "@masar/db";
import { isProductStatusAction } from "@masar/domain";
import { redirect } from "next/navigation";
import { servicePackagePath } from "@/config/admin-services";
import { getAdminDictionary } from "@/i18n/admin";
import { getDb } from "../../db";
import { requireServices } from "../../services/flag";
import { withNotice } from "../blog/notice-path";
import {
  formFailure,
  formIntent,
  readFormValues,
  rejectedForm,
  reviewForm,
  type FieldFormState,
} from "../field-form";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";
import { PACKAGE_LIMITS } from "../services/package-form";
import { packageReview } from "../services/package-view";
import {
  changePackageStatus,
  createPackage,
  readPackageDraft,
  savePackage,
} from "../services/packages";

/** باقات الخدمات (القرار 179): الإنشاء مخفي دائمًا، والعرض للبيع فعل منفصل بصلاحية النشر. */
const INVALID = "services.invalid_request";
const TOKEN_LENGTH = 80;
const ACTION_LENGTH = 32;

export async function createServicePackageAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("catalog.write");
  requireServices();
  const values = readFormValues(formData, PACKAGE_LIMITS);
  const productId = idField(formData, "productId");
  if (productId === null) {
    return rejectedForm(values, formFailure(INVALID));
  }
  const created = await createPackage(context, productId, values);
  if (!created.ok) {
    return rejectedForm(values, created.error);
  }
  redirect(withNotice(servicePackagePath(created.value), "service_package_created"));
}

/** حفظ باقة قائمة. المعروضة للبيع تمر بخطوة مراجعة، فتغييرها يسري فورًا. */
export async function saveServicePackageAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("catalog.write");
  requireServices();
  const values = readFormValues(formData, PACKAGE_LIMITS);
  const productId = idField(formData, "productId");
  const intent = formIntent(formData);
  const row =
    productId === null
      ? null
      : await getServicePackage(getDb(), context.staff.clubId, productId, new Date());
  if (row === null || intent === "edit") {
    return rejectedForm(values, row === null ? formFailure(INVALID) : { error: null, fields: {} });
  }
  const draft = readPackageDraft(values);
  if (!draft.ok) {
    return rejectedForm(values, draft.error);
  }
  if (row.status === "active" && intent !== "confirm") {
    return reviewForm(values, packageReview(draft.value, getAdminDictionary()));
  }
  const lockToken = textField(formData, "lockToken", TOKEN_LENGTH);
  const saved = await savePackage(context, { productId: row.id, lockToken }, draft.value);
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  redirect(withNotice(servicePackagePath(row.id), "service_package_saved"));
}

const STATUS_NOTICES = {
  active: "service_package_published",
  draft: "service_package_hidden",
  archived: "service_package_archived",
} as const;

export async function setServicePackageStatusAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("catalog.publish");
  requireServices();
  const productId = idField(formData, "productId");
  const action = textField(formData, "action", ACTION_LENGTH);
  if (productId === null || !isProductStatusAction(action)) {
    return failed(INVALID);
  }
  const lockToken = textField(formData, "lockToken", TOKEN_LENGTH);
  const changed = await changePackageStatus(context, { productId, lockToken, action });
  if (!changed.ok) {
    return failed(changed.error.reason);
  }
  redirect(withNotice(servicePackagePath(productId), STATUS_NOTICES[changed.value]));
}
