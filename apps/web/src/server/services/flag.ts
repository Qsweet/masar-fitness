import "server-only";
import { notFound } from "next/navigation";
import { getEnv } from "../env";

/**
 * هل بيع الخدمات وحجز مواعيدها مفتوح في هذا النشر (القرار 173)؟ مغلق افتراضيًا (`SERVICES_ENABLED`)،
 * ولا يُفتح والشراء مغلق (parse-env).
 */
export function isServicesEnabled(): boolean {
  const env = getEnv();
  return env.CHECKOUT_ENABLED && env.SERVICES_ENABLED;
}

/** حارس كل صفحة خدمة وكل Server Action لها: والعلم مغلق يرجع 404 قبل أي قراءة أو كتابة. */
export function requireServices(): void {
  if (!isServicesEnabled()) {
    notFound();
  }
}
