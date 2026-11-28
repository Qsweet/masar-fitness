import type { PaymentMarkId } from "@masar/domain";
import type { StaticImageData } from "next/image";
import applePay from "@/assets/payments/apple-pay.svg";
import mada from "@/assets/payments/mada.svg";
import tabby from "@/assets/payments/tabby.svg";
import tamara from "@/assets/payments/tamara.svg";

/**
 * شعارات طرق الدفع بالقائمة المغلقة `PAYMENT_MARK_IDS`، وما يظهر منها يقرره إعداد `club.paymentMarks`.
 * الشعارات من ملفات الجهات الرسمية بلا تعديل في الرسم (القرار 60). ما لا ملف رسميًا له في المستودع يُرسم
 * باسمه نصًّا: التحويل البنكي بأيقونة، وSTC Pay باسمه حتى يُضاف ملف شعاره الرسمي بعد تأكيد قبوله.
 */
export const PAYMENT_MARK_LOGOS: Readonly<Partial<Record<PaymentMarkId, StaticImageData>>> = {
  mada,
  applePay,
  tabby,
  tamara,
};
