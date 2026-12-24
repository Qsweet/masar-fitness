/**
 * نصوص صفحتَي العطل (`[locale]/error.tsx` و`global-error.tsx`) ومصدرها الوحيد؛ القاموسان يستوردانها.
 * ملف صغير مستقل عمدًا: صفحتا العطل مكوّنا عميل تُحمَّل حزمتهما مع كل صفحة، واستيراد القاموس فيهما
 * كان يشحن القاموسين كاملين (نحو 60KB) إلى متصفح كل زائر.
 */
export const systemAr = {
  location: {
    whatsapp: "واتساب",
    whatsappMessage: "مرحبًا، لديّ استفسار عن الاشتراك في نادي مسار الأبطال.",
  },
  notFound: {
    title: "الصفحة غير موجودة",
    lead: "الرابط الذي فتحته غير صحيح أو أن الصفحة نُقلت.",
    home: "العودة للرئيسية",
  },
  error: {
    title: "تعذر تحميل الصفحة",
    lead: "حدث خلل من جهتنا. حاول مرة أخرى، وإن استمر الخلل فراسلنا على واتساب.",
    retry: "حاول مرة أخرى",
  },
};

export const systemEn: typeof systemAr = {
  location: {
    whatsapp: "WhatsApp",
    whatsappMessage: "Hello, I have a question about joining Masters Way.",
  },
  notFound: {
    title: "Page not found",
    lead: "The link you opened is wrong or the page has moved.",
    home: "Back to home",
  },
  error: {
    title: "The page couldn't load",
    lead: "Something went wrong on our side. Try again, and if it keeps happening, message us on WhatsApp.",
    retry: "Try again",
  },
};
