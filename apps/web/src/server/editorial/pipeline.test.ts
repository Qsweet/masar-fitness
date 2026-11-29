import type { TopicRecord } from "@masar/db";
import { describe, expect, it } from "vitest";
import { STATIC_PATHS } from "@/config/routes";
import { createFakeFetcher, createFakeModel, FAKE_USAGE, okReply } from "./fake";
import { FAKE_ARTICLE, INVENTED_URL, NHS_URL, WHO_URL } from "./fake-script";
import { usageCents, worstStageCents } from "./ledger";
import { runPipeline, type PipelineInput } from "./pipeline";
import { containsPersonalData } from "./privacy";

/** المنسّق بنموذج وجالب وهميين (القرار 136): لا شبكة ولا قاعدة. */
const NOW = new Date("2026-12-01T05:00:00Z");

const TOPIC: TopicRecord = {
  id: "00000000-0000-7000-8000-000000000001",
  titleIdea: "عدد أيام التمرين المناسب للمبتدئ",
  intent: "informational",
  targetKeyword: "كم مرة أتمرن",
  locale: "ar",
  blogTopic: "training",
  priority: 1,
  status: "queued",
  attempts: 0,
  articleId: null,
  createdAt: NOW,
};

function setup(overrides: Partial<PipelineInput> = {}) {
  const model = createFakeModel();
  const fetch = createFakeFetcher();
  const input: PipelineInput = {
    client: model.client,
    fetcher: fetch.fetcher,
    topic: TOPIC,
    existing: [{ slug: "three-months-or-a-year", title: "ثلاثة أشهر أم سنة؟" }],
    published: [],
    links: STATIC_PATHS.map((path) => ({ path, title: path })),
    media: [{ id: "00000000-0000-7000-8000-0000000000aa", tags: ["تمرين", "صالة"], altAr: "صالة الأوزان" }],
    includeEnglish: false,
    budgetCents: 15_000,
    consultNote: { title: "استشر مختصًا", text: "معلومات عامة لا تغني عن رأي المختص." },
    now: NOW,
    today: "2026-12-01",
    ...overrides,
  };
  return { model, fetch, input };
}

describe("المسار السعيد", () => {
  it("مسودة صالحة: مرجعان مفحوصان آليًا، والمختلق أُسقط، وتنبيه المختص والأسئلة والغلاف", async () => {
    const { model, fetch, input } = setup();
    const outcome = await runPipeline(input);
    if (!outcome.ok) {
      throw new Error(`expected a draft, got ${outcome.reason}`);
    }
    const { article, ledger } = outcome;
    expect(article.slug).toBe("how-many-days-to-train-per-week");
    expect(article.references.map((ref) => ref.url)).toEqual([WHO_URL, NHS_URL]);
    expect(article.references.every((ref) => ref.machineCheckedAt === NOW)).toBe(true);
    expect(article.references.every((ref) => ref.accessedOn === "2026-12-01")).toBe(true);
    expect(fetch.fetched).toEqual([WHO_URL, NHS_URL, INVENTED_URL]);
    const ar = article.doc.translations.ar;
    expect(article.doc.translations.en).toBeUndefined();
    expect(ar?.cover?.alt).toBe("صالة الأوزان");
    expect(ar?.sections.at(-1)?.id).toBe("faq");
    expect(ar?.sections.flatMap((s) => s.blocks).some((b) => b.type === "note" && b.title === "استشر مختصًا")).toBe(true);
    expect(model.requests.map((request) => request.stage)).toEqual([
      "planner",
      "researcher",
      "writer",
      "safety",
      "seo",
      "language",
    ]);
    expect(ledger.stageLog.find((entry) => entry.stage === "references")).toMatchObject({ kept: 2, dropped: 1 });
  });

  it("الباحث وحده بأداتي الويب على النطاقات المسموحة، والجهد high له وللمدقق", () => {
    const { model, input } = setup();
    return runPipeline(input).then(() => {
      const researcher = model.requests.find((request) => request.stage === "researcher");
      expect(researcher?.webTools?.allowedDomains).toContain("who.int");
      expect(model.requests.filter((request) => request.webTools !== undefined)).toHaveLength(1);
      expect(model.requests.filter((request) => request.effort === "high").map((r) => r.stage)).toEqual([
        "researcher",
        "safety",
      ]);
    });
  });
});

describe("مكافحة الاختلاق", () => {
  it("مرجع مقطعه ليس في الصفحة يُسقط حتى لو كان رابطه حقيقيًا", async () => {
    const { model, input } = setup();
    model.queue("researcher", () =>
      okReply("researcher", {
        references: [
          { url: WHO_URL, title: "t", publisherEn: "WHO", publisherAr: "م", year: 2024, lang: "en", excerpt: "Adults should exercise at least seven hours every single day of the week", claim: "x" },
          { url: NHS_URL, title: "t", publisherEn: "NHS", publisherAr: "ه", year: 2024, lang: "en", excerpt: "do strengthening activities that work all the major muscle groups on at least 2 days a week", claim: "y" },
          { url: "https://example.com/a", title: "t", publisherEn: "X", publisherAr: "س", year: 2024, lang: "en", excerpt: "do strengthening activities that work all the major muscle groups on at least 2 days a week", claim: "z" },
        ],
      }),
    );
    const outcome = await runPipeline(input);
    expect(outcome.ok).toBe(false);
    expect(!outcome.ok && outcome.reason).toBe("insufficient_sources");
    expect(outcome.ledger.stageLog.find((entry) => entry.stage === "references")).toMatchObject({ kept: 1, dropped: 2 });
    expect(model.requests.map((request) => request.stage)).toEqual(["planner", "researcher"]);
  });

  it("إحالة إلى مرجع غير موجود ([9]) توقف الدورة", async () => {
    const { model, input } = setup();
    const broken = JSON.parse(JSON.stringify(FAKE_ARTICLE).replace("[2]", "[9]")) as typeof FAKE_ARTICLE;
    model.queue("writer", () => okReply("writer", broken));
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("invalid_output");
  });

  it("البوابة: خلاصة من جملة واحدة لا تصلح للنشر ⇒ gate_failed ولا مسودة", async () => {
    const { model, input } = setup();
    const single = JSON.parse(
      JSON.stringify(FAKE_ARTICLE).replace("الأسبوع [1]. ويضيف", "الأسبوع [1] ويضيف"),
    ) as typeof FAKE_ARTICLE;
    model.queue("writer", () => okReply("writer", single));
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("gate_failed");
    const language = model.requests.find((request) => request.stage === "language");
    expect(language?.user).toContain("summary");
  });

  it("المحرر اللغوي لا يغيّر الإحالات: حذف إحالة يوقف الدورة", async () => {
    const { model, input } = setup();
    const changed = JSON.parse(JSON.stringify(FAKE_ARTICLE).replace(" [2].", ".")) as typeof FAKE_ARTICLE;
    model.queue("seo", () => okReply("seo", changed));
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("citations_changed");
  });
});

describe("المدقق", () => {
  const fail = () =>
    okReply("safety", {
      verdict: "fail",
      issues: [{ sectionId: "strength", kind: "beyond_source", detail: "عمّم الرقم" }],
      consultCallout: false,
    });

  it("فشل ثم نجاح: مراجعة واحدة للكاتب بالمشكلات، ثم يكمل", async () => {
    const { model, input } = setup();
    model.queue("safety", fail);
    const outcome = await runPipeline(input);
    expect(outcome.ok).toBe(true);
    const writers = model.requests.filter((request) => request.stage === "writer");
    expect(writers).toHaveLength(2);
    expect(writers[1]?.user).toContain("beyond_source");
    expect(outcome.ledger.stageLog.filter((entry) => entry.stage === "safety").map((e) => e.outcome)).toEqual([
      "revise",
      "ok",
    ]);
  });

  it("فشلان: توقف safety_failed بلا محرر سيو", async () => {
    const { model, input } = setup();
    model.queue("safety", fail, fail);
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("safety_failed");
    expect(model.requests.map((request) => request.stage)).toEqual([
      "planner",
      "researcher",
      "writer",
      "safety",
      "writer",
      "safety",
    ]);
  });
});

describe("السقف والتكلفة", () => {
  it("لا مرحلة تتجاوز ما بقي: الباحث أسوأ تكلفته أكبر من الباقي ⇒ budget_exhausted قبل إرساله", async () => {
    const plannerCost = usageCents(FAKE_USAGE.planner, "claude-opus-5-5");
    const budget = plannerCost + worstStageCents("researcher", "claude-opus-5-5") - 1;
    const { model, input } = setup({ budgetCents: budget });
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("budget_exhausted");
    expect(model.requests.map((request) => request.stage)).toEqual(["planner"]);
    expect(outcome.ledger.costCents).toBe(plannerCost);
  });

  it("بلا ميزانية: لا نداء أصلًا", async () => {
    const { model, input } = setup({ budgetCents: 0 });
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("budget_exhausted");
    expect(model.requests).toHaveLength(0);
  });

  it("التكلفة من usage × الجدول بسنتات صحيحة مقرّبة للأعلى، والبحث سنت لكل بحث", async () => {
    expect(usageCents({ inputTokens: 1, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0, webSearches: 0 }, "claude-opus-5-5")).toBe(1);
    expect(usageCents(FAKE_USAGE.researcher, "claude-opus-5-5")).toBe(60 + 20 + 6);
    expect(usageCents(FAKE_USAGE.seo, "claude-opus-5-5")).toBe(Math.ceil((38_000 * 400 + 15_000 * 2000 + 2_000 * 20) / 1e6));
    expect(usageCents(FAKE_USAGE.planner, "unknown-model")).toBe(Math.ceil((15_000 * 1000 + 3_000 * 5000) / 1e6));
    const { input } = setup();
    const outcome = await runPipeline(input);
    const total = outcome.ledger.stageLog.reduce((sum, entry) => sum + entry.costCents, 0);
    expect(outcome.ledger.costCents).toBe(total);
    expect(outcome.ledger.costCents).toBe(250);
  });
});

describe("لا بيانات شخصية للنموذج", () => {
  it("الطلبات من الموضوع والمقالات العامة والمراجع وحدها، بلا بريد ولا جوال ولا هوية", async () => {
    const { model, input } = setup();
    await runPipeline(input);
    for (const request of model.requests) {
      const sent = `${request.system.map((block) => block.text).join("")}${request.user}`;
      expect(containsPersonalData(sent)).toBe(false);
      expect(Object.keys(JSON.parse(request.user) as object).sort()).toEqual(
        expect.not.arrayContaining(["customer", "customers", "orders", "phone", "email", "staff"]),
      );
    }
  });

  it("جوال أو بريد في نص الموضوع يوقف الدورة قبل أي إرسال", async () => {
    const { model, input } = setup({
      topic: { ...TOPIC, titleIdea: "سؤال من العميل 0551234567 عن التمرين", targetKeyword: "البروتين" },
    });
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("personal_data");
    expect(model.requests).toHaveLength(0);
  });

  it.each(["0551234567", "+966 55 123 4567", "٠٥٥١٢٣٤٥٦٧", "a.b@example.com", "1012345678"])(
    "النمط مكتشف: %s",
    (value) => expect(containsPersonalData(`نص ${value} نص`)).toBe(true),
  );

  it("الأرقام الصحية العادية ليست بيانات شخصية", () => {
    expect(containsPersonalData("150–300 دقيقة و2 يومين و2024")).toBe(false);
  });
});

describe("التكرار", () => {
  it("موضوع يشبه مقالًا قائمًا يتوقف بالكود قبل أي نداء", async () => {
    const { model, input } = setup({ existing: [{ slug: "how-many-times-train", title: "كم مرة أتمرن في الأسبوع" }] });
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("duplicate_topic");
    expect(model.requests).toHaveLength(0);
  });

  it("حكم المخطِّط «مكرر» يوقف الدورة بعده مباشرة", async () => {
    const { model, input } = setup();
    model.queue("planner", () =>
      okReply("planner", { verdict: "duplicate", duplicateOf: "x", slug: "x", mainQuestion: "س", subQuestions: [], audience: "ج", internalLinks: [] }),
    );
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("duplicate_topic");
  });

  it("معرّف مأخوذ يُعطى لاحقة", async () => {
    const { input } = setup({ existing: [{ slug: "how-many-days-to-train-per-week", title: "عنوان آخر تمامًا عن الصيام" }] });
    const outcome = await runPipeline(input);
    expect(outcome.ok && outcome.article.slug).toBe("how-many-days-to-train-per-week-2");
  });
});

describe("أعطال النموذج", () => {
  it("رفض النموذج يوقف الدورة model_refused ويُحسب ما استُهلك", async () => {
    const { model, input } = setup();
    model.queue("writer", () => ({ kind: "refused", model: "claude-opus-5-5", usage: FAKE_USAGE.writer }));
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("model_refused");
    expect(outcome.ledger.stageLog.at(-1)).toMatchObject({ stage: "writer", outcome: "failed" });
  });

  it("رد لا يطابق المخطط ⇒ invalid_output", async () => {
    const { model, input } = setup();
    model.queue("planner", () => ({ kind: "ok", text: "{not json", model: "claude-opus-5-5", usage: FAKE_USAGE.planner }));
    const outcome = await runPipeline(input);
    expect(!outcome.ok && outcome.reason).toBe("invalid_output");
  });
});
