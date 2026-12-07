import type { OfferRedemptionMode, PartnerCategory } from "@masar/domain";

export interface StoreOfferCardItem {
  readonly id: string;
  readonly partnerName: string;
  readonly city: string;
  readonly category: PartnerCategory;
  readonly imageSrc: string;
  readonly title: string;
  readonly subtitle: string;
  readonly benefitLabel: string;
  readonly redemptionMode: OfferRedemptionMode;
  readonly eligibilityLabel: string;
  readonly sampleCode: string;
  readonly isFreeGift: boolean;
  readonly isLiveDb?: boolean;
}

export const STORE_CATEGORY_LABELS: Readonly<
  Record<"all" | PartnerCategory, { readonly ar: string; readonly en: string }>
> = {
  all: { ar: "الكل", en: "All" },
  meals: { ar: "مطاعم صحية", en: "Healthy Meals" },
  nutrition: { ar: "مكملات وتغذية", en: "Supplements" },
  recovery: { ar: "استشفاء وعيادات", en: "Recovery" },
  coffee: { ar: "مقاهي مختصة", en: "Coffee" },
  labs: { ar: "مختبرات وفحوصات", en: "Labs" },
  apparel: { ar: "ملابس رياضية", en: "Apparel" },
};

const SHOWCASE_AR: readonly StoreOfferCardItem[] = [
  {
    id: "showcase-meals",
    partnerName: "مطاعم التغذية الصحية",
    city: "الرياض",
    category: "meals",
    imageSrc: "/store/perk-meals.jpg",
    title: "خصم 25% على باقات الوجبات عالية البروتين",
    subtitle: "صالح للطلب من الفرع بمسح QR أو عبر تطبيق الشريك لأعضاء مسار ويلا ستارت.",
    benefitLabel: "خصم 25%",
    redemptionMode: "qr_voucher",
    eligibilityLabel: "أعضاء مسار ويلا ستارت",
    sampleCode: "MASAR-MEAL-25",
    isFreeGift: false,
  },
  {
    id: "showcase-coffee",
    partnerName: "محمصة القهوة المختصة",
    city: "الرياض",
    category: "coffee",
    imageSrc: "/store/perk-coffee.jpg",
    title: "مشروب قهوة مختصة مجاني أسبوعيًا",
    subtitle: "هدية أسبوعية حصرية لمشتركي باقة السنة — يُمسح رمز QR عند الكاشير.",
    benefitLabel: "مجاني أسبوعيًا",
    redemptionMode: "qr_voucher",
    eligibilityLabel: "باقة السنة VIP",
    sampleCode: "MASAR-BREW-FREE",
    isFreeGift: true,
  },
  {
    id: "showcase-nutrition",
    partnerName: "متاجر المكملات الرياضية",
    city: "جميع مناطق المملكة",
    category: "nutrition",
    imageSrc: "/store/perk-nutrition.jpg",
    title: "خصم 20% على الواي بروتين والكرياتين",
    subtitle: "كوبون فريد أحادي الاستخدام يُنسخ فورًا للتسوق من متجر الشريك الإلكتروني.",
    benefitLabel: "خصم 20%",
    redemptionMode: "unique_code",
    eligibilityLabel: "أعضاء مسار ويلا ستارت",
    sampleCode: "MSR-PRO-20X",
    isFreeGift: false,
  },
  {
    id: "showcase-recovery",
    partnerName: "عيادات الاستشفاء الرياضي",
    city: "الرياض",
    category: "recovery",
    imageSrc: "/store/perk-recovery.jpg",
    title: "جلسة استشفاء بالتبريد مجانية + خصم 30%",
    subtitle: "جلسة تعافٍ عضلي مجانية عند تفعيل العضوية وخصم مستمر طوال الاشتراك.",
    benefitLabel: "جلسة مجانية",
    redemptionMode: "qr_voucher",
    eligibilityLabel: "أعضاء النادي",
    sampleCode: "MASAR-CRYO-01",
    isFreeGift: true,
  },
  {
    id: "showcase-labs",
    partnerName: "المختبرات الطبية الشريكة",
    city: "الرياض",
    category: "labs",
    imageSrc: "/store/perk-labs.jpg",
    title: "باقة فحص الفيتامينات والرياضيين بخصم 35%",
    subtitle: "فحص فيتامين د، الحديد، والمؤشرات الحيوية لرفع دقة برنامجك في يلا ستارت.",
    benefitLabel: "خصم 35%",
    redemptionMode: "shared_code",
    eligibilityLabel: "أعضاء مسار ويلا ستارت",
    sampleCode: "MASARLAB35",
    isFreeGift: false,
  },
  {
    id: "showcase-apparel",
    partnerName: "علامات الملابس الرياضية",
    city: "جميع مناطق المملكة",
    category: "apparel",
    imageSrc: "/store/perk-apparel.jpg",
    title: "خصم 15% على ملابس التدريب والأحذية",
    subtitle: "كود خصم حصري للأعضاء النشطين مع توصيل مجاني داخل المملكة.",
    benefitLabel: "خصم 15%",
    redemptionMode: "shared_code",
    eligibilityLabel: "أعضاء مسار ويلا ستارت",
    sampleCode: "MASARFIT15",
    isFreeGift: false,
  },
];

const SHOWCASE_EN: readonly StoreOfferCardItem[] = [
  {
    id: "showcase-meals",
    partnerName: "Clean Fuel Kitchen",
    city: "Riyadh",
    category: "meals",
    imageSrc: "/store/perk-meals.jpg",
    title: "25% Off High-Protein Meal Plans",
    subtitle: "Valid in-store via QR scan or partner app for active Masar & Yalla Start members.",
    benefitLabel: "25% OFF",
    redemptionMode: "qr_voucher",
    eligibilityLabel: "Masar & Yalla Start",
    sampleCode: "MASAR-MEAL-25",
    isFreeGift: false,
  },
  {
    id: "showcase-coffee",
    partnerName: "Roast Lab Specialty",
    city: "Riyadh",
    category: "coffee",
    imageSrc: "/store/perk-coffee.jpg",
    title: "Weekly Complimentary Specialty Coffee",
    subtitle: "Exclusive weekly perk for annual club members via single-use QR voucher.",
    benefitLabel: "FREE WEEKLY",
    redemptionMode: "qr_voucher",
    eligibilityLabel: "VIP Annual",
    sampleCode: "MASAR-BREW-FREE",
    isFreeGift: true,
  },
  {
    id: "showcase-nutrition",
    partnerName: "Apex Nutrition KSA",
    city: "Nationwide KSA",
    category: "nutrition",
    imageSrc: "/store/perk-nutrition.jpg",
    title: "20% Off Whey Protein & Creatine",
    subtitle: "Single-use unique code for instant redemption on the partner store.",
    benefitLabel: "20% OFF",
    redemptionMode: "unique_code",
    eligibilityLabel: "Masar & Yalla Start",
    sampleCode: "MSR-PRO-20X",
    isFreeGift: false,
  },
  {
    id: "showcase-recovery",
    partnerName: "Cryo & Physio Lab",
    city: "Riyadh",
    category: "recovery",
    imageSrc: "/store/perk-recovery.jpg",
    title: "1 Free Cryo Session + 30% Off",
    subtitle: "Complimentary first recovery session plus 30% ongoing member rate.",
    benefitLabel: "FREE SESSION",
    redemptionMode: "qr_voucher",
    eligibilityLabel: "Club Members",
    sampleCode: "MASAR-CRYO-01",
    isFreeGift: true,
  },
  {
    id: "showcase-labs",
    partnerName: "Vitality Sports Labs",
    city: "Riyadh",
    category: "labs",
    imageSrc: "/store/perk-labs.jpg",
    title: "35% Off Athlete Blood Panel",
    subtitle: "Vitamin D, iron, and performance biomarkers synced to your training goals.",
    benefitLabel: "35% OFF",
    redemptionMode: "shared_code",
    eligibilityLabel: "Masar & Yalla Start",
    sampleCode: "MASARLAB35",
    isFreeGift: false,
  },
  {
    id: "showcase-apparel",
    partnerName: "Kinetic Athletics",
    city: "Nationwide KSA",
    category: "apparel",
    imageSrc: "/store/perk-apparel.jpg",
    title: "15% Off Training Apparel & Footwear",
    subtitle: "Exclusive active-member code with complimentary KSA delivery.",
    benefitLabel: "15% OFF",
    redemptionMode: "shared_code",
    eligibilityLabel: "Masar & Yalla Start",
    sampleCode: "MASARFIT15",
    isFreeGift: false,
  },
];

/** عروض نموذجية للمعاينة التفاعلية إلى أن تُضاف اتفاقيات الشركاء الفعلية من لوحة الإدارة. */
export function curatedShowcaseOffers(isArabic: boolean): readonly StoreOfferCardItem[] {
  return isArabic ? SHOWCASE_AR : SHOWCASE_EN;
}
