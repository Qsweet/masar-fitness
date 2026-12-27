import { ADMIN_RETURN_PARAM } from "@/config/admin";

/** صفحة العودة بعد الدخول في نموذجي الدخول والتحقق (القرار 199). الخادم يفحصها ثانية عند الإرسال. */
export function ReturnField({ path }: { readonly path: string | null }) {
  return path === null ? null : <input type="hidden" name={ADMIN_RETURN_PARAM} value={path} />;
}
