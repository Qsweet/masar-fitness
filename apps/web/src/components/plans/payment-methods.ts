import type { BnplAvailability } from "@masar/payments";
import type { Dictionary } from "@/i18n/dictionaries";

type PaymentCopy = Dictionary["payment"];
type PaymentRow = PaymentCopy["methods"][number];

/**
 * صف في قائمة «طرق الدفع» يحمل علامة `provider` هو صف مزوّد تقسيط، ويظهر حين تُضبط مفاتيح ذلك المزوّد على
 * الخادم وحده (`bnplAvailability`). علامة لا يعرفها الكود تُخفي صفها: لا يوعد الزائر بوسيلة لن يجدها.
 */
function isRowVisible(row: PaymentRow, bnpl: BnplAvailability): boolean {
  if (!("provider" in row)) {
    return true;
  }
  if (row.provider === "tabby") {
    return bnpl.tabby;
  }
  return row.provider === "tamara" && bnpl.tamara;
}

/** صفوف القائمة المعروضة بترتيب القاموس: الوسائل الثابتة دائمًا، وصف كل مزوّد تقسيط حين يُفعَّل هو. */
export function visiblePaymentRows(
  methods: PaymentCopy["methods"],
  bnpl: BnplAvailability,
): readonly PaymentRow[] {
  return methods.filter((row) => isRowVisible(row, bnpl));
}

/** سطر الأقساط تحت العنوان: لا معنى له إلا ومزوّد تقسيط واحد على الأقل مفعَّل. */
export function paymentLead(payment: PaymentCopy, bnpl: BnplAvailability): string | undefined {
  return bnpl.tabby || bnpl.tamara ? payment.note : undefined;
}
