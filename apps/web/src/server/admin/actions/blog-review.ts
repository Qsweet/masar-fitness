"use server";

import { recordReview, verifyReference } from "@masar/db";
import { isReviewCheck, isReviewDecision } from "@masar/domain";
import { redirect } from "next/navigation";
import { blogReviewPath } from "@/config/admin-blog";
import { getDb } from "../../db";
import { withNotice } from "../blog/notice-path";
import {
  failureOf,
  readFormValues,
  rejectedForm,
  type FieldFormState,
  type FormValues,
} from "../field-form";
import { failed, idField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";

/**
 * المراجعة (القرار 122): التحقق من مرجع، وقرار المراجع. كلاهما لا يُسجَّل إلا من حساب مربوط بمراجع مسمّى
 * نشط موافق (تفرضه القاعدة داخل المعاملة)، والقرار على النسخة التي رآها المراجع.
 */
const NOTES_LIMIT = 2_400;
const SHORT = 40;

export async function verifyReferenceAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("blog.review");
  const articleId = idField(formData, "id");
  const referenceId = idField(formData, "referenceId");
  if (articleId === null || referenceId === null) {
    return failed("staff.invalid_request");
  }
  const verified = await verifyReference(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    referenceId,
    now: new Date(),
  });
  if (!verified.ok) {
    return failed(verified.error.reason);
  }
  redirect(withNotice(blogReviewPath(articleId), "blog_reference_verified"));
}

export async function recordReviewAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("blog.review");
  const checks = formData.getAll("checks").filter((value) => typeof value === "string");
  const values: FormValues = {
    ...readFormValues(formData, {
      id: SHORT,
      versionId: SHORT,
      decision: SHORT,
      notes: NOTES_LIMIT,
    }),
    checks: checks.filter(isReviewCheck).join(","),
  };
  const articleId = idField(formData, "id");
  const versionId = idField(formData, "versionId");
  const decision = values.decision ?? "";
  if (articleId === null || versionId === null) {
    return rejectedForm(values, { error: "staff.invalid_request", fields: {} });
  }
  // لا قرار افتراضي: المراجع يختار الموافقة أو طلب التعديل صراحةً (القرار 129)
  if (!isReviewDecision(decision)) {
    return rejectedForm(values, {
      error: null,
      fields: { decision: "blog.review.decision_required" },
    });
  }
  const reviewed = await recordReview(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    versionId,
    decision,
    checks: checks.filter(isReviewCheck),
    notes: values.notes ?? "",
    now: new Date(),
  });
  if (!reviewed.ok) {
    return rejectedForm(values, failureOf(reviewed.error));
  }
  const notice = decision === "approved" ? "blog_approved" : "blog_changes_requested";
  redirect(withNotice(blogReviewPath(articleId), notice));
}
