import type { TrackingProvider } from "@masar/domain";

/**
 * مضيفات كل منصة في CSP (ADMIN_A5_TRACKING §6)، من جدول Google الرسمي
 * (https://developers.google.com/tag-platform/security/guides/csp) وقوالب Snap وTikTok الرسمية، وX من
 * سكربته الرسمي `static.ads-twitter.com/uwt.js` نفسه (يرسل إلى `t.co` و`analytics.twitter.com` بـ
 * sendBeacon وXHR وصورة؛ `analytics.x.com` لمواقع x.com وحدها، فلا يلزمنا). OpenAI من جدول CSP في وثيقته
 * الرسمية (https://developers.openai.com/ads/measurement-pixel): `bzr.openai.com` للأحداث (fetch
 * وsendBeacon وصورة احتياطية) و`bzrcdn.openai.com` لإعداد البكسل؛ السكربت نفسه بالـnonce.
 * السكربتات لا تحتاج مضيفًا: `'strict-dynamic'` يثق بما يحمّله سكربتنا ذو الـnonce. تُضاف لمنصة مفعّلة
 * فقط، ولصفحات الموقع لا اللوحة.
 */
export interface CspExtension {
  readonly connect: readonly string[];
  readonly img: readonly string[];
  readonly frame: readonly string[];
}

export const EMPTY_CSP_EXTENSION: CspExtension = { connect: [], img: [], frame: [] };

const GTM = "https://www.googletagmanager.com";
const GOOGLE = "https://www.google.com";
const GOOGLE_SA = "https://www.google.com.sa";
const SNAP = "https://tr.snapchat.com";
const X_TCO = "https://t.co";
const X_ANALYTICS = "https://analytics.twitter.com";
const OPENAI_EVENTS = "https://bzr.openai.com";
const CLARITY = "https://*.clarity.ms";
const CLARITY_BING = "https://c.bing.com";
const OPENAI_CDN = "https://bzrcdn.openai.com";

const GA4_WITH_ADS = [
  GTM,
  "https://*.google-analytics.com",
  "https://*.google.com",
  GOOGLE_SA,
  "https://*.g.doubleclick.net",
] as const;

const HOSTS: Readonly<Record<TrackingProvider, CspExtension>> = {
  gtm: { connect: [GTM, GOOGLE], img: [GTM], frame: [GTM] },
  // الصيغة «مع مزايا الإعلانات» من جدول Google: الموقع مربوط بـGoogle Ads، فيتصل بـdoubleclick
  // أيضًا (القرار 169). إطار GTM في الجدول نفسه لم يُرصد محجوبًا، فلا نفتحه
  ga4: {
    connect: [...GA4_WITH_ADS, "https://pagead2.googlesyndication.com"],
    img: GA4_WITH_ADS,
    frame: [],
  },
  google_ads: {
    connect: [
      GTM,
      "https://www.googleadservices.com",
      "https://googleads.g.doubleclick.net",
      "https://pagead2.googlesyndication.com",
      GOOGLE,
      GOOGLE_SA,
      "https://ad.doubleclick.net",
    ],
    img: [
      GTM,
      "https://www.googleadservices.com",
      "https://googleads.g.doubleclick.net",
      "https://pagead2.googlesyndication.com",
      GOOGLE,
      GOOGLE_SA,
    ],
    frame: [GTM],
  },
  meta: {
    connect: ["https://www.facebook.com", "https://connect.facebook.net"],
    img: ["https://www.facebook.com"],
    frame: [],
  },
  // `tr6` نسخة IPv6 من المستقبِل، والإطار مطابقة كوكي سناب: رُصدا محجوبين بسكربت سناب الحي (القرار 169)
  snap: {
    connect: [SNAP, "https://tr6.snapchat.com"],
    img: [SNAP],
    frame: [SNAP],
  },
  tiktok: {
    connect: ["https://analytics.tiktok.com"],
    img: ["https://analytics.tiktok.com"],
    frame: [],
  },
  x: {
    connect: [X_TCO, X_ANALYTICS],
    img: [X_TCO, X_ANALYTICS],
    frame: [],
  },
  // https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-csp
  clarity: { connect: [CLARITY, CLARITY_BING], img: [CLARITY, CLARITY_BING], frame: [] },
  openai: { connect: [OPENAI_EVENTS, OPENAI_CDN], img: [OPENAI_EVENTS], frame: [] },
};

function union(lists: readonly (readonly string[])[]): string[] {
  return [...new Set(lists.flat())].sort();
}

/** ما تضيفه المنصات المفعّلة، بلا تكرار وبترتيب ثابت. بلا منصة: لا شيء. */
export function trackingCsp(providers: readonly TrackingProvider[]): CspExtension {
  const extensions = providers.map((provider) => HOSTS[provider]);
  return {
    connect: union(extensions.map((item) => item.connect)),
    img: union(extensions.map((item) => item.img)),
    frame: union(extensions.map((item) => item.frame)),
  };
}
