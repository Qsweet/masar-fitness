interface PageShowTarget {
  addEventListener(type: "pageshow", listener: (event: Event) => void): void;
  removeEventListener(type: "pageshow", listener: (event: Event) => void): void;
}

/**
 * صفحة أعادها المتصفح من ذاكرة الرجوع (bfcache، كما يفعل Safari على iOS بعد التحويل إلى صفحة الدفع)
 * تعود بحالتها المجمّدة: زر الدفع معطَّل على «جارٍ فتح صفحة الدفع…». تُحمَّل من جديد من الخادم، فيرسم
 * النموذج بمفتاح الطلب القائم (`reusableIntentKey`) ولا يُنشأ طلب ثانٍ. تحميل عادي لا يمسّه. يرجع دالة الإلغاء.
 */
export function reloadWhenRestored(target: PageShowTarget, reload: () => void): () => void {
  const onPageShow = (event: Event): void => {
    if ("persisted" in event && event.persisted === true) {
      reload();
    }
  };
  target.addEventListener("pageshow", onPageShow);
  return () => {
    target.removeEventListener("pageshow", onPageShow);
  };
}
