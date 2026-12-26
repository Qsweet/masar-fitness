import type { BnplAvailability } from "@masar/payments";
import { PAY_METHODS, type PayMethod } from "@/config/payments";
import type { Dictionary } from "@/i18n/dictionaries";

/**
 * قسم طريقة الدفع في صفحة الشراء كما يُرسل إلى المتصفح: الطرق المفعّلة فعلًا وحدها ونصوصها. يحسبه
 * الخادم من المزوّد المضبوط ومفاتيح التقسيط، فلا يقرأ المتصفح مفتاحًا ولا يرى طريقة غير مفعّلة.
 */
export interface PayView {
  /** البطاقة (مزوّد البطاقات المضبوط) أولًا، ثم كل مزوّد تقسيط مفعّل. */
  readonly methods: readonly PayMethod[];
  readonly title: string;
  /** أين تُدخل بيانات البطاقة: في صفحة المزوّد، لا عندنا. */
  readonly note: string;
  /** أسماء الطرق المفعّلة وحدها: اسم مزوّد غير مفعّل لا يدخل حمولة الصفحة (القرار «الإخفاء حتى المفاتيح»). */
  readonly names: Readonly<Partial<Record<PayMethod, string>>>;
}

type PayCopy = Pick<Dictionary, "paymentSelector" | "onlinePayment">;

/** طريقة واحدة: عنوان «الدفع» بلا اختيار. أكثر: «اختر طريقة الدفع» وأزرار اختيار حقيقية. */
export function toPayView(bnpl: BnplAvailability, copy: PayCopy): PayView {
  const { paymentSelector, onlinePayment } = copy;
  const names: Partial<Record<PayMethod, string>> = { moyasar: paymentSelector.methods.mada };
  if (bnpl.tabby) names.tabby = paymentSelector.methods.tabby;
  if (bnpl.tamara) names.tamara = paymentSelector.methods.tamara;
  const methods = PAY_METHODS.filter((method) => names[method] !== undefined);
  return {
    methods,
    title: methods.length > 1 ? paymentSelector.title : onlinePayment.panel.title,
    note: onlinePayment.panel.payLead,
    names,
  };
}
