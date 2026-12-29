import { providerCategories, type ConsentCategory, type TrackingProvider } from "./providers";

/**
 * اختيار الزائر للقياس (ADMIN_A5_TRACKING §3). القياس يعمل ما لم يوقفه من «إعدادات الخصوصية» (القرار 216)، ومن
 * رفض يبقى رفضه. نسخة النص داخل القيمة.
 * النسخة 2 (القرار 215) أضافت تسجيل التصفح إلى التحليلات: موافقة النسخة 1 تبقى صالحة لما ذكره نصها، ولا تشمله.
 */
export const CONSENT_VERSION = 2;
const OLDEST_VALID_VERSION = 1;
/** منصات أضافها نص أحدث: أول نسخة نص تذكر ما تفعله. */
const SINCE_VERSION: Partial<Readonly<Record<TrackingProvider, number>>> = { clarity: 2 };
export const CONSENT_COOKIE = "masar_consent";
/** 180 يومًا بالثواني. */
export const CONSENT_MAX_AGE_SECONDS = 15_552_000;

export interface Consent {
  readonly analytics: boolean;
  readonly ads: boolean;
  readonly version: number;
  /** وقت الاختيار بثواني يونكس. */
  readonly at: number;
}

const COOKIE_SHAPE = /^v(\d{1,3})\.a([01])\.m([01])\.(\d{1,12})$/;

export function encodeConsent(consent: Consent): string {
  const bit = (value: boolean) => (value ? "1" : "0");
  return `v${String(consent.version)}.a${bit(consent.analytics)}.m${bit(consent.ads)}.${String(consent.at)}`;
}

/** null لقيمة غائبة أو مشوّهة أو بنسخة نص غير معروفة. */
export function parseConsent(raw: string | undefined | null): Consent | null {
  const match = COOKIE_SHAPE.exec(raw ?? "");
  if (match === null) {
    return null;
  }
  const [, version = "", analytics, ads, at = ""] = match;
  const textVersion = Number(version);
  if (textVersion < OLDEST_VALID_VERSION || textVersion > CONSENT_VERSION) {
    return null;
  }
  return {
    version: textVersion,
    analytics: analytics === "1",
    ads: ads === "1",
    at: Number(at),
  };
}

/** زائر لم يختر (القرار 216): القياس يعمل. `at: 0` يميّزه عمّن اختار بنفسه، فلا يُسجَّل له وقت موافقة. */
export const DEFAULT_CONSENT: Consent = {
  analytics: true,
  ads: true,
  version: CONSENT_VERSION,
  at: 0,
};

/** ما يُعمل به: اختيار الزائر، أو الافتراضي إن لم يختر. قيمة موجودة لا تُقرأ قد تكون رفضًا، فهي null (لا قياس). */
export function effectiveConsent(raw: string | undefined | null): Consent | null {
  return raw === undefined || raw === null || raw === "" ? DEFAULT_CONSENT : parseConsent(raw);
}

export function grants(consent: Consent | null, category: ConsentCategory): boolean {
  if (consent === null) {
    return false;
  }
  return category === "analytics" ? consent.analytics : consent.ads;
}

/** وسم المنصة يُحمَّل إن سمح اختيار الزائر بكل فئاتها (GTM: التحليلات والإعلانات معًا) على نص يذكرها. */
export function consentAllows(provider: TrackingProvider, consent: Consent | null): boolean {
  const informed = (consent?.version ?? 0) >= (SINCE_VERSION[provider] ?? OLDEST_VALID_VERSION);
  return informed && providerCategories(provider).every((category) => grants(consent, category));
}

export type GoogleConsentValue = "granted" | "denied";

export interface GoogleConsentState {
  readonly ad_storage: GoogleConsentValue;
  readonly ad_user_data: GoogleConsentValue;
  readonly ad_personalization: GoogleConsentValue;
  readonly analytics_storage: GoogleConsentValue;
}

/** الافتراضي قبل أي تحديث: كله مرفوض (Consent Mode v2). */
export const GOOGLE_CONSENT_DEFAULT: GoogleConsentState = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
};

/** حالة Consent Mode من موافقتنا: الإعلانات تفتح الثلاثة الإعلانية، والتحليلات التخزين التحليلي. */
export function googleConsentState(consent: Consent | null): GoogleConsentState {
  const value = (granted: boolean): GoogleConsentValue => (granted ? "granted" : "denied");
  const ads = value(grants(consent, "ads"));
  return {
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
    analytics_storage: value(grants(consent, "analytics")),
  };
}
