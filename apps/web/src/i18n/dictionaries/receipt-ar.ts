/**
 * نص إيصال الدفع المرسل للعميل، لكل علامة نصها. {name} الاسم، {reference} رقم الطلب، {total} الإجمالي،
 * {link} الرابط.
 */
export const receiptAr = {
  club: "أهلًا {name}، تم تأكيد دفعتك في مسار الأبطال بنجاح ✅\nالمرجع: {reference}\nالإجمالي: {total}\nبطاقة الدخول (QR) والإيصال:\n{link}",
  yallaStart:
    "أهلًا {name}، تم تأكيد دفعتك في يلا ستارت بنجاح ✅\nالمرجع: {reference}\nالإجمالي: {total}\nادخل إلى برنامجك ببريدك المستخدم في الشراء:\n{link}",
  total: "{amount} ر.س",
  /** طلب مقسَّط (القرار 220). {amount}: الإجمالي. {paid}: الدفعة الأولى. */
  firstPayment: "{amount} ر.س، دُفع منها الآن {paid} ر.س",
} as const;
