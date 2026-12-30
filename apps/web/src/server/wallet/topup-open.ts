import "server-only";
import { previewShortcutsAllowed } from "@/server/preview-mode";

/**
 * هل يشحن العميل محفظته من حسابه؟ الدخول برمز واتساب فتح صفحة الحساب للعملاء، وبيع الرصيد قرار مستقل للمالك:
 * مغلق حتى `WALLET_TOPUP_ENABLED=yes` (القرار 219). رصيد موجود يبقى ظاهرًا وصالحًا للدفع.
 */
export function walletTopupOpen(): boolean {
  return process.env.WALLET_TOPUP_ENABLED === "yes" || previewShortcutsAllowed();
}
