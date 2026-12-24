"use server";

import {
  archiveBlogArticle,
  publishBlogArticle,
  requestRereview,
  restoreBlogArticle,
  submitForReview,
} from "@masar/db";
import { redirect } from "next/navigation";
import { ADMIN_ROUTES } from "@/config/admin";
import { blogStatusPath } from "@/config/admin-blog";
import { scheduleIndexNow } from "../../indexnow/notify";
import { getDb } from "../../db";
import { loadAdminArticle } from "../blog/article-view";
import { publishLaunch } from "../blog/launch";
import { withNotice } from "../blog/notice-path";
import { contentProblems } from "../blog/publish-check";
import { failed, idField, textField, type AdminFormState } from "../form";
import { requireStaff } from "../guard";

/**
 * انتقالات المقال من صفحة «الحالة والنشر» (القرار 122). النشر يفحص المحتوى ثم يمر ببوابة القاعدة داخل
 * معاملته؛ النشر والأرشفة يُشعران IndexNow بعد الرد (مطفأ ما دامت الفهرسة مغلقة).
 */
const TOKEN_LIMIT = 40;

export async function submitBlogAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("blog.write");
  const articleId = idField(formData, "id");
  if (articleId === null) {
    return failed("staff.invalid_request");
  }
  const submitted = await submitForReview(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    lockToken: textField(formData, "lockToken", TOKEN_LIMIT),
    now: new Date(),
  });
  if (!submitted.ok) {
    return failed(submitted.error.reason);
  }
  redirect(withNotice(blogStatusPath(articleId), "blog_submitted"));
}

export async function publishBlogAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("blog.publish");
  const articleId = idField(formData, "id");
  const article =
    articleId === null ? null : await loadAdminArticle(context.staff.clubId, articleId);
  if (articleId === null || article === null) {
    return failed("blog.not_found");
  }
  if ((await contentProblems(context.staff.clubId, article.record)).length > 0) {
    return failed("blog.publish.content");
  }
  const published = await publishBlogArticle(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    versionId: idField(formData, "versionId") ?? "",
    now: new Date(),
  });
  if (!published.ok) {
    return failed(published.error.reason);
  }
  const { slug, locales } = published.value;
  scheduleIndexNow({ kind: "article", slug, locales });
  redirect(withNotice(blogStatusPath(articleId), "blog_published"));
}

/** دفعة الإطلاق بلا مراجعة (القرار 152): للمالك وحده، بإقرار صريح. */
export async function publishLaunchAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const { staff } = await requireStaff("blog.publish_unreviewed");
  const selected = new Set(formData.getAll("article").filter((id) => typeof id === "string"));
  if (selected.size === 0) {
    return failed("blog.launch.none_selected");
  }
  if (formData.get("confirm") !== "yes") {
    return failed("blog.launch.confirm_required");
  }
  const left = await publishLaunch(staff, selected);
  redirect(
    left === 0
      ? withNotice(ADMIN_ROUTES.blog, "blog_launch_published")
      : withNotice(ADMIN_ROUTES.blogLaunch, "blog_launch_partial"),
  );
}

export async function archiveBlogAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("blog.publish");
  const articleId = idField(formData, "id");
  if (articleId === null) {
    return failed("staff.invalid_request");
  }
  const archived = await archiveBlogArticle(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    now: new Date(),
  });
  if (!archived.ok) {
    return failed(archived.error.reason);
  }
  if (archived.value.wasLive) {
    scheduleIndexNow({
      kind: "article",
      slug: archived.value.slug,
      locales: archived.value.locales,
    });
  }
  redirect(withNotice(blogStatusPath(articleId), "blog_archived"));
}

export async function restoreBlogAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("blog.publish");
  const articleId = idField(formData, "id");
  if (articleId === null) {
    return failed("staff.invalid_request");
  }
  const restored = await restoreBlogArticle(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    now: new Date(),
  });
  if (!restored.ok) {
    return failed(restored.error.reason);
  }
  redirect(withNotice(blogStatusPath(articleId), "blog_restored"));
}

/** منشور لم يعد مراجعه صالحًا: نسخته المنشورة نفسها «قيد المراجعة» (القرار 129). */
export async function rereviewBlogAction(
  _previous: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const context = await requireStaff("blog.publish");
  const articleId = idField(formData, "id");
  if (articleId === null) {
    return failed("staff.invalid_request");
  }
  const moved = await requestRereview(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    articleId,
    now: new Date(),
  });
  if (!moved.ok) {
    return failed(moved.error.reason);
  }
  redirect(withNotice(blogStatusPath(articleId), "blog_rereview_requested"));
}
