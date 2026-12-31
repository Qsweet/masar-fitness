import type { receiptAr } from "./receipt-ar";
import type { Widen } from "./widen";

/** English payment receipt. Follows the Arabic reference shape. */
export const receiptEn: Widen<typeof receiptAr> = {
  club: "Hi {name}, your Masar Al-Abtal payment is confirmed ✅\nRef: {reference}\nTotal: {total}\nQR Gate Pass & Receipt:\n{link}",
  yallaStart:
    "Hi {name}, your Yalla Start payment is confirmed ✅\nRef: {reference}\nTotal: {total}\nSign in to your program with the email you bought with:\n{link}",
  total: "{amount} SAR",
  /** طلب مقسَّط (القرار 220). {amount}: الإجمالي. {paid}: الدفعة الأولى. */
  firstPayment: "{amount} SAR, {paid} SAR paid now",
};
