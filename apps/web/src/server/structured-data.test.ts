import { describe, expect, it } from "vitest";
import { articleWords } from "@/content/blog/reading-time";
import { article, LABELLED_SOURCE, translation, without } from "@/test/blog-fixtures";
import { serializeJsonLd, type JsonObject } from "./json-ld";
import { articleGraph, homeGraph, type SiteIdentity } from "./structured-data";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";

const IDENTITY: SiteIdentity = {
  origin: "https://example.com",
  locale: "ar",
  clubName: "النادي",
  logoUrl: "https://example.com/logo.png",
};

function graph(data: JsonObject): JsonObject[] {
  return data["@graph"] as JsonObject[];
}

function byType(data: JsonObject, type: string): JsonObject {
  const node = graph(data).find((item) => item["@type"] === type);
  if (node === undefined) {
    throw new Error(`no ${type}`);
  }
  return node;
}

/** المعرّفات المعلنة (عقدة بـ@type) والمشار إليها (كائن فيه @id وحده) في الرسم كله. */
function nodeIds(value: unknown, found = { declared: [] as string[], referenced: [] as string[] }) {
  if (Array.isArray(value)) {
    for (const item of value) {
      nodeIds(item, found);
    }
  } else if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value);
    const id = (value as JsonObject)["@id"];
    if (typeof id === "string") {
      (entries.length === 1 ? found.referenced : found.declared).push(id);
    }
    for (const [, item] of entries) {
      nodeIds(item, found);
    }
  }
  return found;
}

const CRUMBS = [
  { name: "الرئيسية", path: "/" },
  { name: "المدونة", path: "/blog" },
  { name: "العنوان", path: "/blog/how-often-to-train" },
];
const PAGE = {
  crumbs: CRUMBS,
  imageUrl: "https://example.com/pool.jpg",
  section: "التمرين",
};
const PUBLISHED = { article: article(), translation: translation(), ...PAGE };

describe("serializeJsonLd", () => {
  it("لا يمكن لنص المحتوى إغلاق وسم script، والناتج JSON بالقيم نفسها", () => {
    const data = { name: "</script><script>alert(1)</script> & <!--" };
    const text = serializeJsonLd(data);
    expect(text).not.toContain("<");
    expect(text).not.toContain(">");
    expect(text).not.toContain("&");
    expect(JSON.parse(text)).toEqual(data);
  });
});

describe("homeGraph", () => {
  const page = {
    description: "وصف",
    imageUrls: ["https://example.com/a.jpg"],
    club: { settings: SITE_SETTING_DEFAULTS, today: "2027-01-01" },
    faq: [],
  };
  const data = homeGraph(IDENTITY, page);

  it("Organization وExerciseGym وWebSite مترابطة بالمعرّفات", () => {
    expect(graph(data).map((node) => node["@type"])).toEqual([
      "Organization",
      "ExerciseGym",
      "WebSite",
    ]);
    expect(byType(data, "ExerciseGym").parentOrganization).toEqual({
      "@id": "https://example.com/#organization",
    });
  });

  it("العنوان في بريدة والإحداثيات أرقام والهاتف بصيغة دولية", () => {
    const gym = byType(data, "ExerciseGym");
    expect(gym.address).toMatchObject({
      "@type": "PostalAddress",
      addressLocality: "بريدة",
      postalCode: "52581",
      addressCountry: "SA",
    });
    expect(gym.geo).toEqual({
      "@type": "GeoCoordinates",
      latitude: 26.4077931,
      longitude: 43.9038318,
    });
    expect(gym.telephone).toBe("+966163240111");
  });

  it("الحقلان المطلوبان للنشاط المحلي (name وaddress) والموصى بها الظاهرة: geo والهاتف والرابط والساعات", () => {
    const gym = byType(data, "ExerciseGym");
    for (const key of ["name", "address", "geo", "telephone", "url", "openingHoursSpecification"]) {
      expect(gym).toHaveProperty(key);
    }
  });

  it("hasMap: رابط الخريطة الذي أكده المالك", () => {
    expect(byType(data, "ExerciseGym").hasMap).toBe("https://maps.app.goo.gl/YBbFEXF2StKmbn137");
  });

  it("كل معرّف مشار إليه في الرئيسية معلن فيها (الجهة والنادي والموقع)", () => {
    const { declared, referenced } = nodeIds(data);
    expect(declared).toEqual(
      expect.arrayContaining([
        "https://example.com/#organization",
        "https://example.com/#gym",
        "https://example.com/#website",
      ]),
    );
    for (const id of referenced) {
      expect(declared).toContain(id);
    }
  });

  it("ساعات النادي الظاهرة في الصفحة، والإغلاق بعد منتصف الليل كما هو", () => {
    expect(byType(data, "ExerciseGym").openingHoursSpecification).toEqual([
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Saturday", "Sunday", "Monday", "Tuesday", "Wednesday", "Thursday"],
        opens: "06:00",
        closes: "02:00",
      },
      {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: ["Friday"],
        opens: "13:00",
        closes: "00:00",
      },
    ]);
  });

  it("الحسابات الاجتماعية بروابط التذييل نفسها، والبريد وسنة التأسيس", () => {
    const gym = byType(data, "ExerciseGym");
    expect(gym.sameAs).toEqual([
      "https://www.instagram.com/Mmastersway",
      "https://x.com/mmastersway",
      "https://www.snapchat.com/add/Mmastersway",
      "https://www.tiktok.com/@Mmastersway",
      "https://maps.app.goo.gl/YBbFEXF2StKmbn137",
    ]);
    // البريد الرسمي لم يؤكده المالك: فارغ في الافتراضي فلا يُعلَن
    expect(gym.email).toBeUndefined();
    expect(gym.foundingDate).toBe("2018");
    expect(gym.hasMap).toBe("https://maps.app.goo.gl/YBbFEXF2StKmbn137");
    expect(gym.address).toMatchObject({
      streetAddress: "4870 الطريق الدائري الغربي، 8177، حي الرحاب",
    });
  });

  it("البريد يُعلَن حين يدخله المالك", () => {
    const contact = { ...SITE_SETTING_DEFAULTS["club.contact"], email: "info@example.com" };
    const settings = { ...SITE_SETTING_DEFAULTS, "club.contact": contact };
    const withEmail = homeGraph(IDENTITY, { ...page, club: { settings, today: "2027-01-01" } });
    expect(byType(withEmail, "ExerciseGym").email).toBe("info@example.com");
  });

  it("الفترة الخاصة بمداها، والمنتهية لا تُعلَن، والمغلقة بافتتاح وإغلاق عند منتصف الليل", () => {
    const hours = SITE_SETTING_DEFAULTS["club.hours"];
    const period = (from: string, to: string, closed: boolean) => ({
      name: { ar: "رمضان", en: "Ramadan" },
      from,
      to,
      closed,
      gym: {
        satThu: { opens: "13:00", closes: "03:00" },
        fri: { opens: "14:00", closes: "03:00" },
      },
      pool: hours.pool,
    });
    const specials = [
      period("2026-12-01", "2026-12-05", false),
      period("2027-02-08", "2027-03-09", false),
      period("2027-03-10", "2027-03-10", true),
    ];
    const settings = { ...SITE_SETTING_DEFAULTS, "club.hours": { ...hours, specials } };
    const graphed = homeGraph(IDENTITY, { ...page, club: { settings, today: "2027-01-01" } });
    const specs = byType(graphed, "ExerciseGym").openingHoursSpecification;
    expect(specs).toHaveLength(5);
    expect(specs).toContainEqual({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Friday"],
      opens: "14:00",
      closes: "03:00",
      validFrom: "2027-02-08",
      validThrough: "2027-03-09",
    });
    expect(specs).toContainEqual(
      expect.objectContaining({ opens: "00:00", closes: "00:00", validFrom: "2027-03-10" }),
    );
    expect(JSON.stringify(specs)).not.toContain("2026-12-01");
  });

  it("FAQPage للأسئلة الظاهرة وحدها، وبلا أسئلة لا عقدة", () => {
    expect(graph(data).some((node) => node["@type"] === "FAQPage")).toBe(false);
    const faq = [{ question: "هل النادي رجالي فقط؟", answer: "نعم." }];
    const node = byType(homeGraph(IDENTITY, { ...page, faq }), "FAQPage");
    expect(node["@id"]).toBe("https://example.com/#faq");
    expect(node.mainEntity).toEqual([
      {
        "@type": "Question",
        name: "هل النادي رجالي فقط؟",
        acceptedAnswer: { "@type": "Answer", text: "نعم." },
      },
    ]);
  });

  it("لا تقييم ولا آراء (مصدرها موقع آخر) ولا نطاق أسعار", () => {
    const gym = byType(data, "ExerciseGym");
    for (const key of ["aggregateRating", "review", "priceRange"]) {
      expect(gym).not.toHaveProperty(key);
    }
  });
});

describe("articleGraph", () => {
  it("WebPage كيانها BlogPosting بالتواريخ والمراجع، والمراجعة للمنشور", () => {
    const data = articleGraph(IDENTITY, {
      ...PUBLISHED,
    });
    const page = byType(data, "WebPage");
    expect(page.lastReviewed).toBe("2026-11-05");
    expect(page.reviewedBy).toMatchObject({
      "@type": "Person",
      "@id": "https://example.com/team/test-reviewer#person",
      name: "مراجع الاختبار",
      url: "https://example.com/team/test-reviewer",
      jobTitle: "مدرب",
      hasCredential: { "@type": "EducationalOccupationalCredential", name: "شهادة اختبار" },
      worksFor: { "@id": "https://example.com/#organization" },
    });
    const posting = page.mainEntity as JsonObject;
    expect(posting).toMatchObject({
      "@type": "BlogPosting",
      headline: "كم مرة أتمرن في الأسبوع؟",
      datePublished: "2026-11-01",
      dateModified: "2026-11-10",
      inLanguage: "ar",
      image: "https://example.com/pool.jpg",
      articleSection: "التمرين",
      wordCount: articleWords(translation()),
      mainEntityOfPage: { "@id": "https://example.com/blog/how-often-to-train#webpage" },
    });
    expect(posting.author).toMatchObject({ "@type": "Organization", name: "النادي" });
    expect(posting.publisher).toMatchObject({ logo: { url: "https://example.com/logo.png" } });
    expect(posting.citation).toEqual([
      expect.objectContaining({ url: "https://example.org/guide", datePublished: "2024" }),
    ]);
  });

  it("مسار التنقل بروابط مطلقة ومواضع متتالية", () => {
    const data = articleGraph(
      { ...IDENTITY, locale: "en" },
      {
        ...PUBLISHED,
      },
    );
    const list = byType(data, "BreadcrumbList").itemListElement as JsonObject[];
    expect(list.map((item) => [item.position, item.item])).toEqual([
      [1, "https://example.com/en"],
      [2, "https://example.com/en/blog"],
      [3, "https://example.com/en/blog/how-often-to-train"],
    ]);
  });

  it("isPartOf يشير إلى WebSite معلَن في الرسم نفسه، ولغة المرجع inLanguage", () => {
    const data = articleGraph(IDENTITY, {
      article: article(),
      translation: translation({ sources: [LABELLED_SOURCE] }),
      ...PAGE,
    });
    const website = byType(data, "WebSite");
    expect(byType(data, "WebPage").isPartOf).toEqual({ "@id": website["@id"] });
    expect(website).toMatchObject({
      "@id": "https://example.com/#website",
      publisher: { "@id": "https://example.com/#organization" },
    });
    const posting = byType(data, "WebPage").mainEntity as JsonObject;
    expect(posting.citation).toEqual([expect.objectContaining({ inLanguage: "en" })]);
  });

  it("كل إشارة ({@id} وحده) إلى عقدة معلنة في الرسم نفسه", () => {
    const data = articleGraph(IDENTITY, {
      ...PUBLISHED,
    });
    const { declared, referenced } = nodeIds(data);
    expect(referenced.length).toBeGreaterThan(0);
    for (const id of referenced) {
      expect(declared, id).toContain(id);
    }
  });

  it("المسودة: لا مراجعة معلنة ولا تاريخ نشر", () => {
    const rest = without(article({ status: "draft" }), "publishedAt");
    const data = articleGraph(IDENTITY, {
      article: rest,
      translation: translation(),
      ...PAGE,
    });
    const page = byType(data, "WebPage");
    expect(page).not.toHaveProperty("lastReviewed");
    expect(page).not.toHaveProperty("reviewedBy");
    expect(page.mainEntity).not.toHaveProperty("datePublished");
  });
});
