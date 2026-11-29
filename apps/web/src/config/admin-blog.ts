import { ADMIN_ROUTES } from "./admin";

/** روابط صفحات المدونة في اللوحة (القرار 121): المقال وصفحاته الخمس، والشخص. */
/** مقال واحد: محرره بلغة (‎?lang=en‎ للإنجليزية). */
export function blogArticlePath(id: string, locale?: "ar" | "en"): string {
  const base = `${ADMIN_ROUTES.blog}/${id}`;
  return locale === undefined || locale === "ar" ? base : `${base}?lang=${locale}`;
}

export function blogReferencesPath(id: string): string {
  return `${ADMIN_ROUTES.blog}/${id}/references`;
}

export function blogPreviewPath(id: string): string {
  return `${ADMIN_ROUTES.blog}/${id}/preview`;
}

export function blogReviewPath(id: string): string {
  return `${ADMIN_ROUTES.blog}/${id}/review`;
}

/** صفحة حالة المقال وأفعالها: الإرسال للمراجعة والنشر والأرشفة والاستعادة، وما يمنع النشر. */
export function blogStatusPath(id: string): string {
  return `${ADMIN_ROUTES.blog}/${id}/status`;
}

export function blogPersonPath(id: string): string {
  return `${ADMIN_ROUTES.blogPeople}/${id}`;
}
