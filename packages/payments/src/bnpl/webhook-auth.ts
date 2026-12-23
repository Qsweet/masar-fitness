import { secretsEqual } from "../secret";
import type { TabbyConfig } from "./config";

export type TabbyWebhookAuth = "verified" | "rejected" | "not_configured";

/**
 * توثيق إشعار Tabby بالترويسة الثابتة التي سُجّل بها (`header: {title, value}`)، بمقارنة ثابتة الزمن:
 * docs.tabby.ai/pay-in-4-custom-integration/webhooks و docs.tabby.ai/introduction/faq.
 * الوثيقة لا تصف توقيعًا على الجسم، فالترويسة تثبت المصدر وحده والحالة تُقرأ من المزوّد دائمًا.
 */
export function checkTabbyWebhook(config: TabbyConfig, headers: Headers): TabbyWebhookAuth {
  if (config.webhookAuth === undefined) return "not_configured";
  const received = headers.get(config.webhookAuth.headerName);
  return received !== null && secretsEqual(received, config.webhookAuth.value)
    ? "verified"
    : "rejected";
}
