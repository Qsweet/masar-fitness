import { money } from "@masar/domain";
import { describe, expect, it } from "vitest";
import { toPlanViews } from "@/components/plans/plan-view";
import { testPlan } from "@/test/plan-fixtures";
import { SITE_SETTING_DEFAULTS } from "@/config/site-settings";
import { isLegalPageLive } from "@/content/site/legal-live";
import { programFromSlug, programPageView } from "@/components/pages/program-view";
import { defaultDictionary } from "@/i18n/dictionaries";
import { publishedContentPaths } from "@/server/content/content-paths";
import { facilityEntries } from "./facility-list";
import { faqEntries } from "./faq";
import { heroPrice, homePlans, honestBestValue, ratingView } from "./home-view";
import { clubToday, hoursView } from "./hours-view";
import { clubFaq } from "./policy-faq";
import { shownTestimonials } from "./reviews";
import { serviceViews } from "./services-view";
import { statItems } from "./stats";

const D = SITE_SETTING_DEFAULTS;
const EMPTY = { ar: "", en: "" };
const FAQ_ITEM = { question: EMPTY, answer: EMPTY, visible: false, pending: true };
const TESTIMONIAL = {
  quote: EMPTY,
  author: "",
  source: "google" as const,
  consent: false,
  visible: false,
};
const ar = defaultDictionary("ar");
const en = defaultDictionary("en");

const plan = (slug: string, riyals: number, paidMonths: number) =>
  testPlan({
    slug,
    name: { ar: slug, en: slug },
    tier: null,
    price: money(riyals * 100),
    paidMonths,
    bonusMonths: 0,
  });

describe("الأوقات السارية", () => {
  const hours = D["club.hours"];
  const period = {
    name: { ar: "رمضان", en: "Ramadan" },
    from: "2027-02-08",
    to: "2027-03-09",
    closed: false,
    gym: { satThu: { opens: "13:00", closes: "03:00" }, fri: { opens: "14:00", closes: "03:00" } },
    pool: hours.pool,
  };

  it("المعتاد بلا سطر فترة", () => {
    const view = hoursView(hours, ar, "ar", "2027-01-01");
    expect(view.notice).toBeNull();
    expect(view.gym).toEqual([
      { days: "السبت – الخميس", range: "6:00 ص – 2:00 ص" },
      { days: "الجمعة", range: "1:00 م – 12:00 ص" },
    ]);
    expect(view.pool[0]?.range).toBe("8:00 ص – 11:30 م");
  });

  it("الفترة الخاصة تحل محل المعتاد باسمها ومداها", () => {
    const view = hoursView({ ...hours, specials: [period] }, ar, "ar", "2027-02-10");
    expect(view.notice).toBe("أوقات رمضان، من 8 فبراير 2027 إلى 9 مارس 2027.");
    expect(view.gym[0]?.range).toBe("1:00 م – 3:00 ص");
    expect(hoursView({ ...hours, specials: [period] }, en, "en", "2027-02-10").notice).toBe(
      "Ramadan hours, from 8 February 2027 to 9 March 2027.",
    );
    expect(hoursView({ ...hours, specials: [period] }, ar, "ar", "2027-03-10").notice).toBeNull();
  });

  it("فترة «مغلق» بلا جداول", () => {
    const closed = { ...period, closed: true };
    const view = hoursView({ ...hours, specials: [closed] }, ar, "ar", "2027-02-10");
    expect(view).toMatchObject({ closed: true, gym: [], pool: [] });
    expect(view.notice).toContain("النادي مغلق في رمضان");
  });

  it("اليوم بتقويم الرياض لا UTC", () => {
    expect(clubToday(new Date("2027-02-07T21:30:00Z"))).toBe("2027-02-08");
    expect(clubToday(new Date("2027-02-07T20:30:00Z"))).toBe("2027-02-07");
  });
});

describe("التقييم والأرقام", () => {
  const rating = { showLine: false, show: true, value: "4.5", count: "1841", asOf: "2026-11-28" };

  it("الافتراضي بلا تقييم، والشريط دون رقمين لا يُرسم", () => {
    expect(ratingView(D["club.rating"], ar, "ar")).toBeNull();
    expect(statItems({ dictionary: ar, facts: D["club.facts"], rating: null })).toHaveLength(1);
  });

  it("التقييم بمصدره وتاريخه حين يدخله المالك", () => {
    const view = ratingView(rating, ar, "ar");
    expect(view).toMatchObject({ value: "4.5", countValue: "1,841", count: "من 1,841 مراجعة" });
    expect(view?.source).toBe("بحسب ملف النادي على Google في 28 نوفمبر 2026.");
    expect(ratingView({ ...rating, show: false }, ar, "ar")).toBeNull();
    expect(ratingView({ ...rating, asOf: "" }, ar, "ar")).toBeNull();
    const facts = { ...D["club.facts"], machinesOver: "60" };
    const items = statItems({ dictionary: ar, facts, rating: view });
    expect(items.map((item) => item.value)).toEqual(["2018", "4.5", "1,841", "+60"]);
  });
});

describe("الأسئلة والمرافق والآراء", () => {
  it("الافتراضي: لا سؤال ظاهر، والمرافق المؤكدة ظاهرة ومنها الساونا وغرفة البخار", () => {
    expect(faqEntries(D["home.faq"], "ar")).toEqual([]);
    const names = facilityEntries(D["home.facilities"], "ar").map((entry) => entry.name);
    expect(names).toEqual(expect.arrayContaining(["ساونا", "غرفة بخار", "مسبح داخلي"]));
    expect(facilityEntries(D["home.facilities"], "en").map((entry) => entry.name)).toContain(
      "Steam room",
    );
    expect(shownTestimonials(D["home.testimonials"])).toEqual([]);
  });

  it("السؤال يظهر بعد رفع التعليق، وبلغة لها نصه", () => {
    const first = D["home.faq"].items[0] ?? FAQ_ITEM;
    const shown = { ...first, visible: true, pending: false };
    const arabicOnly = { ...shown, question: { ar: "سؤال؟", en: "" } };
    const faq = { items: [shown, arabicOnly, { ...first, visible: true, pending: true }] };
    expect(faqEntries(faq, "ar")).toHaveLength(2);
    expect(faqEntries(faq, "en")).toHaveLength(1);
  });

  it("الرأي لا يظهر بلا موافقة ولو عُلّم ظاهرًا", () => {
    const first = D["home.testimonials"].items[0] ?? TESTIMONIAL;
    const items = [
      { ...first, visible: true, consent: false },
      { ...first, visible: true, consent: true },
    ];
    expect(shownTestimonials({ items })).toHaveLength(1);
  });
});

describe("عضويات الرئيسية بأسعار 2027", () => {
  const four = [plan("m1", 430, 1), plan("m3", 649, 3), plan("m6", 2249, 6), plan("m12", 3999, 12)];
  const all = [...four, plan("m2", 860, 2)];

  it("حتى أربع تُعرض كلها، ومع أكثر منها الشهر وثلاثة أشهر فأكثر، وأربع على الأكثر", () => {
    expect(homePlans(four).map((item) => item.slug)).toEqual(["m1", "m3", "m6", "m12"]);
    expect(homePlans(all).map((item) => item.slug)).toEqual(["m1", "m3", "m6", "m12"]);
    const nine = [...four.slice(0, 3), plan("m9", 3000, 9), ...four.slice(3)];
    expect(homePlans(nine).map((item) => item.slug)).toEqual(["m1", "m3", "m9", "m12"]);
    const noMonth = [...all.slice(1), plan("m2b", 870, 2)];
    expect(homePlans(noMonth).map((item) => item.slug)).toEqual(["m3", "m6", "m12"]);
  });

  it("«تبدأ العضويات من» بأقل سعر ظاهر، والتوفير مقارنة بالشهر الظاهر معها", () => {
    const views = honestBestValue(toPlanViews(homePlans(all), "ar", true, D["club.contact"]), all);
    expect(views.filter((view) => view.isBestValue).map((view) => view.slug)).toEqual(["m3"]);
    expect(views.map((view) => view.savingsText !== undefined)).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect(views[2]?.monthlyText).toContain("375");
  });

  it("«الأكثر قيمة» لا توضع في الرئيسية وفي صفحة العضويات أوفر منها", () => {
    const cheapMonth = [...four, plan("m2", 200, 2)];
    const shown = toPlanViews(homePlans(cheapMonth), "ar", true, D["club.contact"]);
    expect(honestBestValue(shown, cheapMonth).some((view) => view.isBestValue)).toBe(false);
  });
});

describe("سطر السعر في الواجهة (القرار 202)", () => {
  const month = plan("m1", 430, 1);
  const year = plan("m12", 1499, 12);

  it("السنوي بما يعادله شهريًا وإجماليه بسعره الساري، باللغتين", () => {
    for (const locale of ["ar", "en"] as const) {
      expect(heroPrice([month, year], locale)).toMatchObject({
        kind: "annual",
        monthly: { amount: "125" },
        total: { amount: "1,499" },
      });
    }
  });

  it("بلا سنوي: أقل سعر معروض، وبلا اشتراكات: لا سطر", () => {
    expect(heroPrice([plan("m3", 699, 3), month], "ar")).toMatchObject({
      kind: "from",
      price: { amount: "430" },
    });
    expect(heroPrice([], "ar")).toBeUndefined();
  });
});

describe("أسئلة ما قبل الاشتراك (القرار 203)", () => {
  const plans = [plan("m1", 430, 1), plan("m6", 999, 6), plan("m12", 1499, 12)];
  const both = { tabby: false, tamara: true };
  function entries(locale: "ar" | "en", bnpl = both, faq = D["home.faq"]) {
    const dictionary = defaultDictionary(locale);
    return clubFaq({
      dictionary,
      locale,
      settings: { "home.faq": faq },
      plans: toPlanViews(plans, locale, true, D["club.contact"], bnpl),
      bnpl,
      hours: hoursView(D["club.hours"], dictionary, locale, "2027-01-10"),
    });
  }
  const answer = (list: ReturnType<typeof entries>, question: string) =>
    list.find((entry) => entry.question === question)?.answer;

  it("ثمانية أسئلة باللغتين، والأرقام من مصادرها بلا قوس متبقٍّ", () => {
    for (const locale of ["ar", "en"] as const) {
      const list = entries(locale);
      expect(list).toHaveLength(8);
      expect(JSON.stringify(list)).not.toContain("{month}");
      expect(list.some((entry) => /[{}]/u.test(entry.answer))).toBe(false);
    }
    const list = entries("ar");
    const { policy } = ar.faq;
    expect(answer(list, policy.freeze.question)).toContain("60 يومًا");
    expect(answer(list, policy.installments.question)).toContain("6 أشهر و12 شهرًا عبر تمارا");
    expect(answer(list, policy.hours.question)).toContain("6:00 ص");
  });

  it("بلا مزوّد تقسيط لا يظهر سؤاله، وسؤال اللوحة المطابق يحل محل الجاهز", () => {
    const { policy } = ar.faq;
    const none = entries("ar", { tabby: false, tamara: false });
    expect(answer(none, policy.installments.question)).toBeUndefined();
    const own = {
      question: { ar: policy.pool.question, en: "" },
      answer: { ar: "جواب المالك", en: "" },
      visible: true,
      pending: false,
    };
    const list = entries("ar", both, { items: [own] });
    expect(list).toHaveLength(8);
    expect(answer(list, policy.pool.question)).toBe("جواب المالك");
  });
});

describe("البرامج", () => {
  const sources = { dictionary: ar, settings: D, locale: "ar" } as const;

  it("ثلاث بطاقات بوصفها ورابط صفحتها وواتساب برقم الإعداد، بلا سعر", () => {
    const views = serviceViews(sources);
    expect(views.map((view) => view.href)).toEqual([
      "/programs/personal-training",
      "/programs/rehab",
      "/programs/adult-swimming",
    ]);
    expect(views[1]?.note).toContain("ليس علاجًا طبيعيًا");
    expect(views[0]?.askHref).toContain("https://wa.me/966553240111?text=");
    expect(JSON.stringify(views)).not.toMatch(/ر\.س|ريال|SAR/);
  });

  it("صفحة البرنامج: النقاط المعلّقة لا تظهر، والمقطع المجهول لا برنامج له", () => {
    expect(programFromSlug("rehab")).toBe("rehab");
    expect(programFromSlug("adult-swimming")).toBe("swimming");
    expect(programFromSlug("be-strong-45")).toBeUndefined();
    const view = programPageView("rehab", sources);
    expect(view.points).toEqual([]);
    // الأسئلة من الحقائق المؤكدة، ولا عنصر نائب يبقى فيها
    expect(view.questions[0]?.answer).toContain("جهة صحية مرخصة");
    expect(view.questions[1]?.answer).toBe("للرجال من 18 عامًا فأكثر.");
    expect(JSON.stringify(view.questions)).not.toMatch(/[{]\w+[}]/);
    const rehab = D["program.rehab"];
    const confirmed = rehab.points.map((point) => ({ ...point, visible: true, pending: false }));
    const settings = { ...D, "program.rehab": { ...rehab, points: confirmed } };
    expect(programPageView("rehab", { ...sources, settings }).points).toHaveLength(4);
    expect(serviceViews({ ...sources, dictionary: en, locale: "en" })[0]?.href).toBe(
      "/en/programs/personal-training",
    );
  });
});

describe("الصفحتان القانونيتان وخريطة الموقع", () => {
  const terms = D["legal.terms"];

  it("المسودة لا تُفتح ولا تدخل الخريطة", () => {
    expect(isLegalPageLive(terms)).toBe(false);
    expect(publishedContentPaths(D)).toEqual([
      "/location",
      "/programs/personal-training",
      "/programs/rehab",
      "/programs/adult-swimming",
    ]);
  });

  it("تُفتح بالنشر والمراجعة معًا", () => {
    const live = { ...terms, published: true, reviewed: true, updatedOn: "2027-01-01" };
    expect(isLegalPageLive(live)).toBe(true);
    expect(isLegalPageLive({ ...live, reviewed: false })).toBe(false);
    expect(isLegalPageLive({ ...live, sections: [] })).toBe(false);
    expect(publishedContentPaths({ ...D, "legal.terms": live })).toContain("/terms");
    expect(publishedContentPaths({ ...D, "legal.terms": live })).not.toContain("/returns");
  });
});
