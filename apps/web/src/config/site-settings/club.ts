import { CLUB_HOURS_DEFAULT, type SettingValues } from "@masar/domain";

/**
 * افتراضيات بيانات النادي (ADMIN_A3_CONTENT §5): المصدر الواحد للتواصل والعنوان والأوقات، وتُعدَّل من
 * اللوحة بإصدار محتوى. المنشور هنا ما أكده المالك وحده (docs/research/OLD_SITE_GAP.md «أجوبة المالك»
 * 2026-11-28): العنوان والإحداثيات والرمز من ملف Google الرسمي. ما لم يُؤكَّد (البريد، السجل التجاري،
 * الرقم الضريبي، تقييم Google، التقسيط وSTC Pay، عدد الأجهزة) فارغ أو مطفأ حتى يدخله المالك.
 */
export const CONTACT_DEFAULT: SettingValues["club.contact"] = {
  phone: "+966163240111",
  whatsapp: "+966553240111",
  email: "",
  street: {
    ar: "4870 الطريق الدائري الغربي، 8177، حي الرحاب",
    en: "4870 Western Ring Road, 8177, Ar Rihab",
  },
  locality: { ar: "بريدة", en: "Buraidah" },
  postalCode: "52581",
  latitude: "26.4077931",
  longitude: "43.9038318",
  mapUrl: "https://maps.app.goo.gl/YBbFEXF2StKmbn137",
  directionsUrl: "",
  plusCode: "CW53+4G",
};

export const SOCIAL_DEFAULT: SettingValues["club.social"] = {
  instagram: "https://www.instagram.com/Mmastersway",
  x: "https://x.com/mmastersway",
  snapchat: "https://www.snapchat.com/add/Mmastersway",
  tiktok: "https://www.tiktok.com/@Mmastersway",
};

export const FACTS_DEFAULT: SettingValues["club.facts"] = {
  foundedYear: "2018",
  machinesOver: "",
  commercialRegistration: "",
  showCommercialRegistration: false,
  vatNumber: "",
  showVatNumber: false,
};

/**
 * تقييم Google بلا افتراضي ظاهر (القرار 165): السطر والشارة مطفآن والرقمان فارغان. لا رقم مكتوب في
 * الكود يُعرض محتوى حيًّا: السطر يظهر حين يدخل المالك الرقمين في اللوحة ويفعّله وينشر، وإعداد محفوظ غير
 * صالح يعود إلى هذا الافتراضي فلا يُرسم شيء.
 */
export const RATING_DEFAULT: SettingValues["club.rating"] = {
  showLine: false,
  value: "",
  count: "",
  show: false,
  asOf: "",
};

export const PAYMENT_MARKS_DEFAULT: SettingValues["club.paymentMarks"] = {
  mada: true,
  applePay: true,
  stcPay: false,
  tabby: false,
  tamara: false,
  bank: true,
};

/** في المجال لأن مولّد مواعيد المدربين وأمر إدخالهم يقرآنه خارج الويب (القرار 189). */
export const HOURS_DEFAULT: SettingValues["club.hours"] = CLUB_HOURS_DEFAULT;

/** تقويم النادي: اليوم الذي تُحسب به الفترة الخاصة السارية ونافذة شريط الإعلان. */
export const CLUB_TIME_ZONE = "Asia/Riyadh";
