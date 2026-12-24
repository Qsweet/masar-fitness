/**
 * دورة حياة المقال (القرار 121). الحالة تصف نسخة العمل؛ النسخة الظاهرة في الموقع منفصلة عنها
 * (`published_version_id`)، فتعديل مقال منشور يعيده مسودةً ويبقى المنشور ظاهرًا حتى يُنشر التعديل.
 */
export const BLOG_STATUSES = ["draft", "in_review", "approved", "published", "archived"] as const;
export type BlogStatus = (typeof BLOG_STATUSES)[number];

export const BLOG_TRANSITIONS = [
  "submit",
  "approve",
  "request_changes",
  "publish",
  "publish_unreviewed",
  "archive",
  "restore",
  "rereview",
] as const;
export type BlogTransition = (typeof BLOG_TRANSITIONS)[number];

/** من أين يجوز كل انتقال، وإلى أين. ما ليس هنا ممنوع. */
const TABLE: Readonly<Record<BlogTransition, { from: readonly BlogStatus[]; to: BlogStatus }>> = {
  submit: { from: ["draft"], to: "in_review" },
  approve: { from: ["in_review"], to: "approved" },
  request_changes: { from: ["in_review", "approved"], to: "draft" },
  publish: { from: ["approved"], to: "published" },
  /** نشر المالك لدفعة الإطلاق بلا مراجعة (القرار 152): شروطه في `canPublishUnreviewed` */
  publish_unreviewed: { from: ["draft", "in_review"], to: "published" },
  archive: { from: ["draft", "in_review", "approved", "published"], to: "archived" },
  restore: { from: ["archived"], to: "draft" },
  /** منشور لم يعد مراجعه صالحًا (القرار 129): النسخة نفسها تعود إلى المراجعة */
  rereview: { from: ["published"], to: "in_review" },
};

export function isBlogStatus(value: unknown): value is BlogStatus {
  return BLOG_STATUSES.some((status) => status === value);
}

/** الحالة بعد الانتقال، أو null إن لم يجز من هذه الحالة. */
export function nextBlogStatus(from: BlogStatus, transition: BlogTransition): BlogStatus | null {
  const rule = TABLE[transition];
  return rule.from.includes(from) ? rule.to : null;
}

/**
 * نسخة جديدة من المحتوى تُبطل أي مراجعة سابقة: المراجعة لنسخة بعينها. المؤرشف لا يُعدَّل (يُستعاد أولًا).
 */
export function statusAfterEdit(from: BlogStatus): BlogStatus | null {
  return from === "archived" ? null : "draft";
}
