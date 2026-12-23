import type { Metadata } from "next";
import { ONLINE_PATH } from "@/config/routes";
import { online as t } from "@/i18n/dictionaries/online-ar";
import type { JsonObject } from "@/server/json-ld";
import { DEFAULT_YALLA_CMS, type YallaCmsConfig } from "./cms";
import { hasYallaHost, yallaOrigin } from "../public-origin";

const PUBLIC_INDEXABLE_SCREENS = new Set(["store", "program"]);
const MAX_PUBLIC_FAQS = 4;
function resolveYallaCanonical(origin: string): {
  readonly baseOrigin: string;
  readonly canonicalUrl: string;
} {
  const normalized = origin.replace(/\/+$/, "");
  if (hasYallaHost()) {
    const standaloneOrigin = yallaOrigin();
    return { baseOrigin: standaloneOrigin, canonicalUrl: `${standaloneOrigin}/` };
  }
  return { baseOrigin: normalized, canonicalUrl: `${normalized}${ONLINE_PATH}` };
}

const SEO_KEYWORDS = [
  "يلا ستارت",
  "Yalla Start",
  "تدريب أونلاين السعودية",
  "تحليل القوام بالذكاء الاصطناعي",
  "مدرب شخصي أونلاين للرجال والنساء",
  "خطة غذائية من المطبخ السعودي",
  "تمارين منزلية بدون أجهزة",
  "قياس النبض بالكاميرا rPPG",
  "رؤية السعودية 2030 الرياضة",
] as const;

export function buildOnlineMetadata(
  screen: string,
  origin: string,
  cms: YallaCmsConfig = DEFAULT_YALLA_CMS,
): Metadata {
  const isPublic = PUBLIC_INDEXABLE_SCREENS.has(screen);
  const allowIndex = process.env.SITE_INDEXABLE === "true" && isPublic;
  const { baseOrigin, canonicalUrl } = resolveYallaCanonical(origin);
  const ogImage =
    cms.seo.ogImage === "/online/yalla-start-lime-holo-hero.jpg"
      ? `${baseOrigin}/online/og-yalla-start.jpg`
      : cms.seo.ogImage.startsWith("https://")
        ? cms.seo.ogImage
        : `${baseOrigin}${cms.seo.ogImage}`;
  const title = isPublic ? cms.seo.metaTitle : t.brand;
  const description = cms.seo.metaDescription;

  return {
    metadataBase: new URL(baseOrigin),
    title: { absolute: title },
    description,
    keywords: [...SEO_KEYWORDS],
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "يلا ستارت",
    },
    alternates: isPublic ? { canonical: canonicalUrl } : undefined,
    openGraph: isPublic
      ? {
          type: "website",
          locale: "ar_SA",
          url: canonicalUrl,
          siteName: "يلا ستارت — Yalla Start",
          title,
          description,
          images: [{ url: ogImage, width: 1200, height: 630, type: "image/jpeg", alt: title }],
        }
      : undefined,
    twitter: isPublic
      ? {
          card: "summary_large_image",
          title,
          description,
          images: [ogImage],
        }
      : undefined,
    robots: allowIndex ? { index: true, follow: true } : { index: false, follow: false },
  };
}

const WEBAPP_FEATURES = [
  "تحليل القوام والتمارين بـ 33 نقطة عبر الكاميرا محلياً بدون رفع فيديو",
  "توجيه صوتي فوري باللهجة السعودية ومراجعة مدربين ومدربات معتمدين",
  "قياس النبض والاستشفاء العصبي (rPPG) من الكاميرا بدون ساعة ذكية",
  "خطة غذائية من المطبخ السعودي مع بدائل فورية وقائمة مقاضي أسبوعية",
  "برامج مخصصة للرجال والنساء (18+) لخسارة الوزن وبناء العضلات ورفع اللياقة",
] as const;

/** مسار التنقل من رئيسية النادي: على مضيف مستقل صفحة يلا ستارت هي الجذر نفسه، فلا مسار يُعلن. */
function breadcrumb(origin: string, url: string): JsonObject[] {
  if (hasYallaHost()) return [];
  return [
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "الرئيسية", item: `${origin}/ar` },
        { "@type": "ListItem", position: 2, name: "يلا ستارت", item: url },
      ],
    },
  ];
}

export function buildOnlineJsonLdGraph(
  origin: string,
  cms: YallaCmsConfig = DEFAULT_YALLA_CMS,
): JsonObject {
  const { baseOrigin, canonicalUrl: url } = resolveYallaCanonical(origin);
  const orgId = `${url}#organization`;
  const appId = `${url}#webapp`;
  const logoUrl = cms.seo.ogImage.startsWith("https://")
    ? cms.seo.ogImage
    : `${baseOrigin}${cms.seo.ogImage}`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: "يلا ستارت — Yalla Start",
        alternateName: ["Yalla Start", "يلا ستارت"],
        url,
        logo: logoUrl,
        areaServed: { "@type": "Country", name: "Saudi Arabia" },
        description: cms.seo.metaDescription,
      },
      {
        "@type": "WebApplication",
        "@id": appId,
        name: "يلا ستارت — Yalla Start",
        url,
        applicationCategory: "HealthApplication",
        operatingSystem: "Web, iOS, Android",
        inLanguage: "ar-SA",
        publisher: { "@id": orgId },
        offers: {
          "@type": "Offer",
          priceCurrency: "SAR",
          availability: "https://schema.org/InStock",
          url,
        },
        featureList: [...WEBAPP_FEATURES],
      },
      {
        "@type": "FAQPage",
        mainEntity: cms.faqs.slice(0, MAX_PUBLIC_FAQS).map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
      ...breadcrumb(origin, url),
    ],
  };
}
