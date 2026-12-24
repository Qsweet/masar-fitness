import type { Locale } from "../locales";

/** ما تعرضه صفحتا العطل: عنوان وسطر وإعادة محاولة، وقناة واتساب، وعودة للرئيسية. */
export interface BoundaryCopy {
  readonly error: { readonly title: string; readonly lead: string; readonly retry: string };
  readonly whatsapp: string;
  readonly whatsappMessage: string;
  readonly home: string;
}

/**
 * نصوص صفحتي العطل (`error.tsx` و`global-error.tsx`) في ملف وحدها. الصفحتان مكوّنا عميل يُحمَّلان مع كل
 * صفحة، فما تستوردانه ينزل إلى كل زائر: استيراد القاموس كاملًا كان يحمّل نصوص الموقع باللغتين مع كل صفحة.
 * القاموسان يقرآن هذه القيم من هنا، فالنص معرَّف مرة واحدة.
 */
export const BOUNDARY_COPY: Record<Locale, BoundaryCopy> = {
  ar: {
    error: {
      title: "تعذر تحميل الصفحة",
      lead: "حدث خلل من جهتنا. حاول مرة أخرى، وإن استمر الخلل فراسلنا على واتساب.",
      retry: "حاول مرة أخرى",
    },
    whatsapp: "واتساب",
    whatsappMessage: "مرحبًا، لديّ استفسار عن الاشتراك في نادي مسار الأبطال.",
    home: "العودة للرئيسية",
  },
  en: {
    error: {
      title: "The page couldn't load",
      lead: "Something went wrong on our side. Try again, and if it keeps happening, message us on WhatsApp.",
      retry: "Try again",
    },
    whatsapp: "WhatsApp",
    whatsappMessage: "Hello, I have a question about joining Masters Way.",
    home: "Back to home",
  },
};
