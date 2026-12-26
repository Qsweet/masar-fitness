import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { article, draft, translation } from "@/test/blog-fixtures";
import { buildLlmsTxt } from "./llms";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { CONTACT_DEFAULT, RATING_DEFAULT } from "@/config/site-settings/club";
import { defaultDictionary } from "@/i18n/dictionaries";
import type { Article } from "@/content/blog/types";

const llms = (articles: readonly Article[], onlineOpen = false, rating = RATING_DEFAULT) =>
  buildLlmsTxt({
    origin: ORIGIN,
    yallaUrl: `${ORIGIN}/online`,
    articles,
    dictionaries: { ar: defaultDictionary("ar"), en: defaultDictionary("en") },
    contact: CONTACT_DEFAULT,
    rating,
    hours: SITE_SETTING_DEFAULTS["club.hours"],
    plans: [PLAN],
    passes: [
      { name: { ar: "تذكرة أسبوع", en: "Week pass" }, paidDays: 7, price: money(20_000, "SAR") },
    ],
    onlineOpen,
  });

const ORIGIN = "https://example.com";
const PLAN = {
  name: { ar: "اشتراك 3 أشهر", en: "3 months" },
  paidMonths: 3,
  bonusMonths: 1,
  price: money(64_900, "SAR"),
};

describe("buildLlmsTxt", () => {
  it("الأوقات والعمر وجدول الأسعار من مصادرها باللغتين، ويلا ستارت بلا وعود", () => {
    const text = llms([], true);
    expect(text).toContain("- النادي: السبت – الخميس 6:00 ص – 2:00 ص، الجمعة 1:00 م – 12:00 ص");
    expect(text).toContain("- للرجال: من 18 عامًا فأكثر.");
    expect(text).toContain("| اشتراك 3 أشهر | 4 أشهر، منها شهر مجانًا | 649\u00a0ر.س |");
    expect(text).toContain("| 3 months | 4 months, including 1 month free | 649\u00a0SAR |");
    expect(text).toContain(`- [مرافق النادي](${ORIGIN}/facilities)`);
    expect(text).toContain("| تذكرة أسبوع | أسبوع واحد | 200\u00a0ر.س |");
    expect(text).not.toMatch(/100%|2030|rPPG/);
  });

  it("حقائق النادي وروابط الصفحات باللغتين", () => {
    const text = llms([]);
    expect(text.startsWith("# مسار الأبطال الرياضي\n\n> ")).toBe(true);
    expect(text).toContain("- 4870 الطريق الدائري الغربي، 8177، حي الرحاب، بريدة 52581");
    expect(text).toContain("- 4870 Western Ring Road, 8177, Ar Rihab, Buraidah 52581");
    expect(text).toContain("https://maps.app.goo.gl/YBbFEXF2StKmbn137");
    expect(text).toContain(`- [موقع النادي والاتجاهات](${ORIGIN}/location)`);
    expect(text).toContain(`- [Personal training](${ORIGIN}/en/programs/personal-training)`);
    expect(text).toContain("+966163240111");
    expect(text).toContain("- https://maps.app.goo.gl/YBbFEXF2StKmbn137");
    expect(text).toContain(`- [سياسة الخصوصية](${ORIGIN}/privacy)`);
    expect(text).toContain(`- [Privacy policy](${ORIGIN}/en/privacy)`);
    expect(text).toContain(`- [العضويات](${ORIGIN}/memberships)`);
    expect(text).toContain(`(${ORIGIN}/en/tools/cost-per-visit)`);
    expect(text).not.toContain("/blog");
  });

  it("سطر تقييم Google يغيب بالافتراضي، ويظهر نصًّا برابط ملف النادي بلغتيه حين يفعّله المالك", () => {
    const map = "https://maps.app.goo.gl/YBbFEXF2StKmbn137";
    const off = llms([]);
    expect(off).not.toContain("جوجل");
    expect(off).not.toContain("Google reviews");
    expect(off).toContain(`- ${map}`);
    const text = llms([], false, {
      ...RATING_DEFAULT,
      showLine: true,
      value: "4.5",
      count: "1903",
    });
    expect(text).toContain(`- [4.5 في جوجل · عدد التقييمات 1,903](${map})`);
    expect(text).toContain(`- [4.5 from 1,903 Google reviews](${map})`);
  });

  it("المقالات المنشورة فقط بلغتها", () => {
    const text = llms([
      article({ slug: "live", translations: { ar: translation({ title: "منشور" }) } }),
      draft({ slug: "secret" }),
    ]);
    expect(text).toContain(`- [منشور](${ORIGIN}/blog/live): وصف قصير للمقال.`);
    expect(text).not.toContain("secret");
    expect(text).not.toContain("/en/blog");
  });

  it("رابط يلا ستارت يُعلن والمنصة مفتوحة فقط", () => {
    expect(llms([])).not.toContain("/online");
    expect(llms([], true)).toContain(`- [Yalla Start](${ORIGIN}/online)`);
  });
});
