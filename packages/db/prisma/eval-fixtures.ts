import type {
  OfferBenefitKind,
  OfferEligibilityTier,
  OfferQuotaPeriod,
  OfferRedemptionMode,
  PartnerCategory,
} from "@masar/domain";

export const EVAL_PHONE_PREFIX = "+9665099000";
export const EVAL_PARTNER_SLUG_PREFIX = "eval-";
export const EVAL_PROVIDER = "eval_seed";

const BILL_MEAL_1 = 24_500;
const BILL_MEAL_2 = 31_000;
const BILL_MEAL_3 = 18_500;
const BILL_MEAL_4 = 42_000;
const BILL_MEAL_5 = 29_000;
const BILL_COFFEE_1 = 2_400;
const BILL_COFFEE_2 = 2_800;
const BILL_COFFEE_3 = 2_600;
const BILL_CRYO_1 = 65_000;
const BILL_CRYO_2 = 55_000;
const BILL_CRYO_3 = 72_000;

const MEAL_BILLS = [BILL_MEAL_1, BILL_MEAL_2, BILL_MEAL_3, BILL_MEAL_4, BILL_MEAL_5] as const;
const COFFEE_BILLS = [BILL_COFFEE_1, BILL_COFFEE_2, BILL_COFFEE_3] as const;
const CRYO_BILLS = [BILL_CRYO_1, BILL_CRYO_2, BILL_CRYO_3] as const;

export interface EvalCustomerSpec {
  readonly index: number;
  readonly name: string;
  readonly mobile: string;
  readonly phoneE164: string;
  readonly planSlug: "one-year" | "six-months" | "three-months";
  readonly priceMinor: number;
  readonly paid: boolean;
  readonly daysAgo: number;
  readonly expireSoonDays?: number;
  readonly walletBalanceMinor: number;
  readonly walletBonusMinor: number;
}

export const EVAL_CUSTOMERS: readonly EvalCustomerSpec[] = [
  {
    index: 1,
    name: "خالد الدوسري",
    mobile: "0509900001",
    phoneE164: "+966509900001",
    planSlug: "one-year",
    priceMinor: 149_900,
    paid: true,
    daysAgo: 10,
    walletBalanceMinor: 50_000,
    walletBonusMinor: 5_000,
  },
  {
    index: 2,
    name: "سلمان القحطاني",
    mobile: "0509900002",
    phoneE164: "+966509900002",
    planSlug: "six-months",
    priceMinor: 99_900,
    paid: true,
    daysAgo: 7,
    walletBalanceMinor: 35_000,
    walletBonusMinor: 0,
  },
  {
    index: 3,
    name: "فهد الشمري",
    mobile: "0509900003",
    phoneE164: "+966509900003",
    planSlug: "three-months",
    priceMinor: 69_900,
    paid: true,
    daysAgo: 4,
    expireSoonDays: 9,
    walletBalanceMinor: 20_000,
    walletBonusMinor: 2_500,
  },
  {
    index: 4,
    name: "تركي الحربي",
    mobile: "0509900004",
    phoneE164: "+966509900004",
    planSlug: "one-year",
    priceMinor: 149_900,
    paid: true,
    daysAgo: 2,
    walletBalanceMinor: 80_000,
    walletBonusMinor: 10_000,
  },
  {
    index: 5,
    name: "عبدالله الزهراني",
    mobile: "0509900005",
    phoneE164: "+966509900005",
    planSlug: "six-months",
    priceMinor: 99_900,
    paid: true,
    daysAgo: 0,
    walletBalanceMinor: 15_000,
    walletBonusMinor: 0,
  },
  {
    index: 6,
    name: "نواف المطيري",
    mobile: "0509900006",
    phoneE164: "+966509900006",
    planSlug: "three-months",
    priceMinor: 69_900,
    paid: false,
    daysAgo: 0,
    walletBalanceMinor: 0,
    walletBonusMinor: 0,
  },
];

export interface EvalPartnerSpec {
  readonly slug: string;
  readonly nameAr: string;
  readonly nameEn: string;
  readonly category: PartnerCategory;
  readonly cityAr: string;
  readonly cityEn: string;
  readonly commissionBps: number;
  readonly portalPin: string;
  readonly offer: {
    readonly titleAr: string;
    readonly titleEn: string;
    readonly subtitleAr: string;
    readonly subtitleEn: string;
    readonly benefitKind: OfferBenefitKind;
    readonly benefitLabelAr: string;
    readonly benefitLabelEn: string;
    readonly redemptionMode: OfferRedemptionMode;
    readonly sharedCode?: string;
    readonly eligibilityTier: OfferEligibilityTier;
    readonly quotaPeriod: OfferQuotaPeriod;
    readonly sampleRedeemedBillsMinor?: readonly number[];
    readonly uniqueCodePrefix?: string;
    readonly uniqueCodeCount?: number;
  };
}

export const EVAL_PARTNERS: readonly EvalPartnerSpec[] = [
  {
    slug: "eval-calo-riyadh",
    nameAr: "مطعم كالوري هيلثي",
    nameEn: "Calo Healthy Kitchen",
    category: "meals",
    cityAr: "الرياض",
    cityEn: "Riyadh",
    commissionBps: 500,
    portalPin: "112233",
    offer: {
      titleAr: "خصم 25% على باقات الوجبات عالية البروتين",
      titleEn: "25% Off High-Protein Meal Plans",
      subtitleAr: "صالح للطلب من الفرع بمسح QR أو عبر تطبيق الشريك لأعضاء مسار ويلا ستارت.",
      subtitleEn:
        "Valid in-store via QR scan or partner app for active Masar & Yalla Start members.",
      benefitKind: "percentage_discount",
      benefitLabelAr: "خصم 25%",
      benefitLabelEn: "25% OFF",
      redemptionMode: "qr_voucher",
      eligibilityTier: "any_active_member",
      quotaPeriod: "monthly",
      sampleRedeemedBillsMinor: MEAL_BILLS,
    },
  },
  {
    slug: "eval-roast-lab",
    nameAr: "محمصة روست لاب المختصة",
    nameEn: "Roast Lab Specialty",
    category: "coffee",
    cityAr: "الرياض",
    cityEn: "Riyadh",
    commissionBps: 0,
    portalPin: "223344",
    offer: {
      titleAr: "مشروب قهوة مختصة مجاني أسبوعيًا",
      titleEn: "Weekly Complimentary Specialty Coffee",
      subtitleAr: "هدية أسبوعية حصرية لمشتركي باقة السنة — يُمسح رمز QR عند الكاشير.",
      subtitleEn: "Exclusive weekly perk for annual club members via single-use QR voucher.",
      benefitKind: "free_item",
      benefitLabelAr: "مجاني أسبوعيًا",
      benefitLabelEn: "FREE WEEKLY",
      redemptionMode: "qr_voucher",
      eligibilityTier: "vip_annual",
      quotaPeriod: "weekly",
      sampleRedeemedBillsMinor: COFFEE_BILLS,
    },
  },
  {
    slug: "eval-apex-nutrition",
    nameAr: "أبيكس للمكملات الرياضية",
    nameEn: "Apex Sports Nutrition",
    category: "nutrition",
    cityAr: "جميع مناطق المملكة",
    cityEn: "Nationwide KSA",
    commissionBps: 700,
    portalPin: "334455",
    offer: {
      titleAr: "خصم 20% على الواي بروتين والكرياتين",
      titleEn: "20% Off Whey Protein & Creatine",
      subtitleAr: "كوبون فريد أحادي الاستخدام يُنسخ فورًا للتسوق من متجر الشريك الإلكتروني.",
      subtitleEn: "Single-use unique code for instant redemption on the partner store.",
      benefitKind: "percentage_discount",
      benefitLabelAr: "خصم 20%",
      benefitLabelEn: "20% OFF",
      redemptionMode: "unique_code",
      eligibilityTier: "any_active_member",
      quotaPeriod: "monthly",
      uniqueCodePrefix: "EVAL-PRO-",
      uniqueCodeCount: 25,
    },
  },
  {
    slug: "eval-cryo-clinic",
    nameAr: "عيادة كرايو للاستشفاء الرياضي",
    nameEn: "Cryo & Physio Lab",
    category: "recovery",
    cityAr: "الرياض",
    cityEn: "Riyadh",
    commissionBps: 800,
    portalPin: "445566",
    offer: {
      titleAr: "جلسة استشفاء بالتبريد مجانية + خصم 30%",
      titleEn: "1 Free Cryo Session + 30% Off",
      subtitleAr: "جلسة تعافٍ عضلي مجانية عند تفعيل العضوية وخصم مستمر طوال الاشتراك.",
      subtitleEn: "Complimentary first recovery session plus 30% ongoing member rate.",
      benefitKind: "free_item",
      benefitLabelAr: "جلسة مجانية",
      benefitLabelEn: "FREE SESSION",
      redemptionMode: "qr_voucher",
      eligibilityTier: "active_club_member",
      quotaPeriod: "once",
      sampleRedeemedBillsMinor: CRYO_BILLS,
    },
  },
  {
    slug: "eval-vitality-labs",
    nameAr: "مختبرات فيتاليتي الرياضية",
    nameEn: "Vitality Sports Labs",
    category: "labs",
    cityAr: "الرياض",
    cityEn: "Riyadh",
    commissionBps: 600,
    portalPin: "556677",
    offer: {
      titleAr: "باقة فحص الفيتامينات والرياضيين بخصم 35%",
      titleEn: "35% Off Athlete Blood Panel",
      subtitleAr: "فحص فيتامين د، الحديد، والمؤشرات الحيوية لرفع دقة برنامجك في يلا ستارت.",
      subtitleEn: "Vitamin D, iron, and performance biomarkers synced to your training goals.",
      benefitKind: "percentage_discount",
      benefitLabelAr: "خصم 35%",
      benefitLabelEn: "35% OFF",
      redemptionMode: "shared_code",
      sharedCode: "MASARLAB35",
      eligibilityTier: "any_active_member",
      quotaPeriod: "monthly",
    },
  },
  {
    slug: "eval-kinetic-gear",
    nameAr: "كينيتك للملابس الرياضية",
    nameEn: "Kinetic Athletics",
    category: "apparel",
    cityAr: "جميع مناطق المملكة",
    cityEn: "Nationwide KSA",
    commissionBps: 500,
    portalPin: "667788",
    offer: {
      titleAr: "خصم 15% على ملابس التدريب والأحذية",
      titleEn: "15% Off Training Apparel & Footwear",
      subtitleAr: "كود خصم حصري للأعضاء النشطين مع توصيل مجاني داخل المملكة.",
      subtitleEn: "Exclusive active-member code with complimentary KSA delivery.",
      benefitKind: "percentage_discount",
      benefitLabelAr: "خصم 15%",
      benefitLabelEn: "15% OFF",
      redemptionMode: "shared_code",
      sharedCode: "MASARFIT15",
      eligibilityTier: "any_active_member",
      quotaPeriod: "monthly",
    },
  },
];
