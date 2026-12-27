import "server-only";
import { getEnv } from "../env";

/**
 * هل بيع الخدمات وحجز مواعيدها مفتوح في هذا النشر (القرار 173)؟ مغلق افتراضيًا (`SERVICES_ENABLED`)،
 * ولا يُفتح والشراء مغلق (parse-env). بلا Next، فيقرؤه عامل البريد أيضًا.
 */
export function isServicesEnabled(): boolean {
  const env = getEnv();
  return env.CHECKOUT_ENABLED && env.SERVICES_ENABLED;
}
