"use server";

import { redirect } from "next/navigation";
import { blogArticlePath, blogReferencesPath } from "@/config/admin-blog";
import { applyBlockOp } from "../blog/block-sections";
import { EDITOR_FIELDS, readEditorValues } from "../blog/editor-form";
import { applyReferenceOp, readReferenceValues } from "../blog/references-form";
import { CREATE_FIELDS, createArticle, saveArticle } from "../blog/save-article";
import { saveReferences } from "../blog/save-references";
import { readFormValues, rejectedForm, type FieldFormState } from "../field-form";
import { textField } from "../form";
import { withNotice } from "../blog/notice-path";
import { requireStaff } from "../guard";

const CREATE_LIMIT = 4_000;
const OP_LIMIT = 40;

/** مقال جديد مسودةً، ثم إلى محرره. */
export async function createBlogArticleAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("blog.write");
  const limits = Object.fromEntries(CREATE_FIELDS.map((name) => [name, CREATE_LIMIT]));
  const values = readFormValues(formData, limits);
  const created = await createArticle(context, values, new Date());
  if (!created.ok) {
    return rejectedForm(values, created.error);
  }
  redirect(withNotice(blogArticlePath(created.value.id), "blog_created"));
}

/** حفظ المحرر نسخة جديدة، أو عملية بنيوية على الكتل تعيد النموذج بلا حفظ. */
export async function saveBlogArticleAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("blog.write");
  const values = readEditorValues(formData);
  const op = textField(formData, "op", OP_LIMIT);
  if (op !== "") {
    const next = { ...applyBlockOp(values, op), [EDITOR_FIELDS.structure]: "1" };
    return rejectedForm(next, { error: null, fields: {} });
  }
  const saved = await saveArticle(context, values, new Date());
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  const locale = values[EDITOR_FIELDS.locale] === "en" ? "en" : "ar";
  redirect(withNotice(blogArticlePath(saved.value.id, locale), "blog_saved"));
}

/** حفظ مراجع النسخة نسخة جديدة، أو عملية بنيوية عليها. */
export async function saveBlogReferencesAction(
  _previous: FieldFormState,
  formData: FormData,
): Promise<FieldFormState> {
  const context = await requireStaff("blog.write");
  const values = readReferenceValues(formData, ["id", "lockToken", "structure"]);
  const op = textField(formData, "op", OP_LIMIT);
  if (op !== "") {
    return rejectedForm(
      { ...applyReferenceOp(values, op), structure: "1" },
      { error: null, fields: {} },
    );
  }
  const saved = await saveReferences(context, values, new Date());
  if (!saved.ok) {
    return rejectedForm(values, saved.error);
  }
  redirect(withNotice(blogReferencesPath(saved.value.id), "blog_references_saved"));
}
