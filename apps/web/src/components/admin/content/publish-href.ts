import { hasPermission, type StaffRole } from "@masar/domain";
import { ADMIN_ROUTES } from "@/config/admin";

/** «راجع وانشر»: صفحة النشر نفسها لمن يملكه، وإلا ملخص المسودة. كان يقود إلى الملخص فيُظن أن الضغطة نشرت. */
export function publishHref(role: StaffRole): string {
  return hasPermission(role, "content.publish")
    ? ADMIN_ROUTES.contentPublish
    : ADMIN_ROUTES.content;
}
