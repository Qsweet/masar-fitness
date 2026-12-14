import type { Metadata } from "next";
import { online as t } from "@/i18n/dictionaries/online-ar";
import { landing as landingCopy } from "@/i18n/dictionaries/online-landing-ar";
import type { JsonObject } from "@/server/json-ld";

const PUBLIC_INDEXABLE_SCREENS = new Set(["store", "program"]);
const MAX_PUBLIC_FAQS = 4;
const OFFICIAL_YALLA_ORIGIN = "https://yallastart.co";

function resolveYallaCanonical(origin: string): { readonly baseOrigin: string; readonly canonicalUrl: string } {
  const normalized = origin.replace(/\/+$/, "");
  const isOfficialHost =
    normalized === OFFICIAL_YALLA_ORIGIN ||
    normalized === "https://www.yallastart.co" ||
    process.env.YALLA_START_DOMAIN?.trim().toLowerCase() === "yallastart.co";
  if (isOfficialHost) {
    return { baseOrigin: OFFICIAL_YALLA_ORIGIN, canonicalUrl: `${OFFICIAL_YALLA_ORIGIN}/` };
  }
  return { baseOrigin: normalized, canonicalUrl: `${normalized}/ar/online` };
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

export function buildOnlineMetadata(screen: string, origin: string): Metadata {
  const isPublic = PUBLIC_INDEXABLE_SCREENS.has(screen);
  const allowIndex = process.env.SITE_INDEXABLE === "true" && isPublic;
  const { baseOrigin, canonicalUrl } = resolveYallaCanonical(origin);
  const ogImage = `${baseOrigin}/online/yalla-start-lime-holo-hero.jpg`;
  const title = isPublic
    ? "يلا ستارت — Yalla Start | جسمك. هدفك. خطتك. تدريب وتغذية بالذكاء الاصطناعي"
    : t.brand;
  const description =
    "منصة يلا ستارت السعودية للتدريب الرياضي والتغذية بإشراف مدربين معتمدين للرجال والنساء: تحليل القوام والتمارين بالكاميرا (33 نقطة) محلياً بخصوصية 100%، قياس النبض rPPG، ووجبات من مطبخك السعودي.";

  return {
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
          images: [{ url: ogImage, width: 1280, height: 720, alt: title }],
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

export function buildOnlineJsonLdGraph(origin: string): JsonObject {
  const { baseOrigin, canonicalUrl: url } = resolveYallaCanonical(origin);
  const orgId = `${url}#organization`;
  const appId = `${url}#webapp`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: "يلا ستارت — Yalla Start",
        alternateName: ["Yalla Start", "يلا ستارت"],
        url,
        logo: `${baseOrigin}/online/yalla-start-lime-holo-hero.jpg`,
        areaServed: { "@type": "Country", name: "Saudi Arabia" },
        description:
          "منصة إلكترونية سعودية متكاملة تربط الرياضة والتغذية الصحية بالأفراد عبر مدربين معتمدين وتقنيات الذكاء الاصطناعي المتوافقة مع رؤية المملكة 2030.",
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
        featureList: [
          "تحليل القوام والتمارين بـ 33 نقطة عبر الكاميرا محلياً بدون رفع فيديو",
          "توجيه صوتي فوري باللهجة السعودية ومراجعة مدربين ومدربات معتمدين",
          "قياس النبض والاستشفاء العصبي (rPPG) من الكاميرا بدون ساعة ذكية",
          "خطة غذائية من المطبخ السعودي مع بدائل فورية وقائمة مقاضي أسبوعية",
          "برامج مخصصة للرجال والنساء (18+) لخسارة الوزن وبناء العضلات ورفع اللياقة",
        ],
      },
      {
        "@type": "FAQPage",
        mainEntity: landingCopy.qa.slice(0, MAX_PUBLIC_FAQS).map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "الرئيسية", item: `${origin}/ar` },
          { "@type": "ListItem", position: 2, name: "يلا ستارت", item: url },
        ],
      },
    ],
  };
}
