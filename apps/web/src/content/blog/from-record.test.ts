import type { PersonRecord, PublicArticleRecord } from "@masar/db";
import { describe, expect, it } from "vitest";
import { articleFromRecord, blogPerson, sourcesFor } from "./from-record";

/** القراءة من القاعدة إلى المقال المرسوم (القرار 121): المراجع والتواريخ والمراجع البشري. */
const TZ = "Asia/Riyadh";

const PERSON: PersonRecord = {
  id: "p1",
  slug: "coach-one",
  name: { ar: "اسم المدرب", en: "" },
  role: { ar: "مدرب", en: "" },
  credentials: { ar: "شهادة", en: "" },
  bio: { ar: "", en: "" },
  photoAssetId: null,
  photo: null,
  canAuthor: false,
  canReview: true,
  active: true,
  consent: true,
  consentRecordedAt: new Date("2026-11-01T00:00:00Z"),
  staffUserId: null,
  lockToken: "1",
};

const REFERENCE = {
  id: "r1",
  position: 1,
  url: "https://example.org/a",
  title: "Title",
  publisher: { ar: "Publisher", en: "Publisher" },
  year: 2020,
  lang: "en",
  accessedOn: "2026-11-25",
  excerpt: "",
  verifiedAt: null,
  verifiedBy: null,
};

const DOC = {
  translations: {
    ar: {
      title: "عنوان",
      description: "وصف",
      keyTakeaways: [],
      sections: [{ id: "s", heading: "سؤال؟", blocks: [{ type: "list", items: ["أ"] }] }],
    },
  },
};

function record(change: Partial<PublicArticleRecord> = {}): PublicArticleRecord {
  return {
    id: "a1",
    slug: "a-one",
    topic: "training",
    status: "draft",
    firstPublishedAt: null,
    showsPublished: false,
    version: {
      id: "v1",
      seq: 1,
      doc: DOC,
      digest: "",
      coverAssetId: null,
      aiAssisted: false,
      locales: ["ar"],
      origin: "staff",
      createdBy: null,
      createdAt: new Date("2026-11-24T22:00:00Z"),
      topic: "training",
      authorId: null,
      author: null,
      references: [REFERENCE],
      media: [],
    },
    review: null,
    author: null,
    ...change,
  };
}

describe("المقال من سجل القاعدة", () => {
  it("المسودة: يوم النسخة بمنطقة النادي، بلا تاريخ نشر ولا مراجع", () => {
    const article = articleFromRecord(record(), TZ);
    expect(article).toMatchObject({ status: "draft", updatedAt: "2026-11-25" });
    expect(article).not.toHaveProperty("publishedAt");
    expect(article).not.toHaveProperty("reviewer");
  });

  it("المنشور: تاريخ أول نشر، والمراجع الظاهر بتاريخ مراجعته، والتحديث لا يسبق النشر", () => {
    const published = record({
      status: "published",
      showsPublished: true,
      firstPublishedAt: new Date("2026-11-27T09:00:00Z"),
      review: {
        id: "rv",
        versionId: "v1",
        decision: "approved",
        checks: [],
        notes: "",
        reviewer: PERSON,
        staffUserId: "s1",
        createdAt: new Date("2026-11-26T09:00:00Z"),
      },
    });
    const article = articleFromRecord(published, TZ);
    expect(article).toMatchObject({
      status: "published",
      publishedAt: "2026-11-27",
      updatedAt: "2026-11-27",
      reviewedAt: "2026-11-26",
      reviewer: { slug: "coach-one", name: { ar: "اسم المدرب", en: "اسم المدرب" } },
    });
  });

  it("مراجع نُزعت صفته: لا يظهر اسمه وإن بقي نشطًا موافقًا", () => {
    const review = {
      id: "rv",
      versionId: "v1",
      decision: "approved" as const,
      checks: [],
      notes: "",
      reviewer: { ...PERSON, canReview: false },
      staffUserId: "s1",
      createdAt: new Date("2026-11-26T09:00:00Z"),
    };
    const shown = record({
      showsPublished: true,
      firstPublishedAt: new Date("2026-11-27T09:00:00Z"),
      review,
    });
    expect(articleFromRecord(shown, TZ)).not.toHaveProperty("reviewer");
  });

  it("مراجع سحب موافقته أو عُطِّل: لا يظهر اسمه (والبوابة تستبعد المقال)", () => {
    const hidden = record({
      showsPublished: true,
      firstPublishedAt: new Date("2026-11-27T09:00:00Z"),
      review: {
        id: "rv",
        versionId: "v1",
        decision: "approved",
        checks: [],
        notes: "",
        reviewer: { ...PERSON, consent: false },
        staffUserId: "s1",
        createdAt: new Date("2026-11-26T09:00:00Z"),
      },
    });
    expect(articleFromRecord(hidden, TZ)).not.toHaveProperty("reviewer");
  });

  it("نص لا يطابق المخطط (HTML أو حقل مجهول): لا مقال", () => {
    const html = { translations: { ar: { ...DOC.translations.ar, html: "<script>" } } };
    expect(
      articleFromRecord(record({ version: { ...record().version, doc: html } }), TZ),
    ).toBeNull();
  });

  it("النص كما حُفظ حرفًا بحرف: مسافة طرف المقطع بين النص والرابط لا تُقص", () => {
    const segments = [
      { type: "text", text: "انظر " },
      { type: "link", text: "الاشتراكات", href: "/memberships" },
      { type: "text", text: " قبل الدفع." },
    ];
    const block = { type: "paragraph", segments };
    const doc = {
      translations: {
        ar: { ...DOC.translations.ar, sections: [{ id: "s", heading: "س؟", blocks: [block] }] },
      },
    };
    const article = articleFromRecord(record({ version: { ...record().version, doc } }), TZ);
    expect(article?.translations.ar?.sections[0]?.blocks[0]).toEqual(block);
  });

  it("الناشر الواحد للغتين بلغة المرجع، والمكتوب بكل لغة بلغة الصفحة", () => {
    expect(sourcesFor("ar", [REFERENCE])[0]).toMatchObject({ lang: "en", publisherLang: "en" });
    const split = { ...REFERENCE, publisher: { ar: "ناشر", en: "Publisher" } };
    expect(sourcesFor("ar", [split])[0]).not.toHaveProperty("publisherLang");
    expect(sourcesFor("en", [split])[0]?.publisher).toBe("Publisher");
  });

  it("الشخص: صفحته الإنجليزية حين كُتب اسمه وصفته بها", () => {
    expect(blogPerson(PERSON).locales).toEqual(["ar"]);
    const english = {
      ...PERSON,
      name: { ar: "اسم", en: "Name" },
      role: { ar: "مدرب", en: "Coach" },
    };
    expect(blogPerson(english).locales).toEqual(["ar", "en"]);
  });
});
