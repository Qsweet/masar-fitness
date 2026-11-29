/** مساعدات اختبار المدونة: محتوى نسخة صالح الشكل، وشخص، ومقال، ومراجع مسمّى مربوط بحساب. */
import { randomUUID } from "node:crypto";
import type { BlogTopic, PersonInput } from "@masar/domain";
import type { Db } from "../client";
import { createPerson } from "../blog/people";
import type { ReferenceInput } from "../blog/types";
import type { VersionContent } from "../blog/version-insert";
import { createBlogArticle } from "../blog/write";
import { createTestStaff, type TestStaff } from "./staff-fixtures";

/** لاحقة عشوائية قصيرة للمعرّفات الفريدة في الاختبار. */
function suffix(): string {
  return randomUUID().slice(0, SUFFIX_LENGTH);
}

const SUFFIX_LENGTH = 8;

export const TEST_REFERENCE: ReferenceInput = {
  url: "https://example.org/guideline",
  title: "Physical activity guideline",
  publisher: { ar: "جهة النشر", en: "Publisher" },
  year: 2020,
  lang: "en",
  accessedOn: "2026-11-25",
  excerpt: "Adults should do at least 150 minutes.",
};

/** محتوى نسخة بعنوان قابل للتمييز؛ القاعدة لا تتحقق من كتل `doc` (يفعله الموقع). */
export function blogContent(title = "عنوان الاختبار", change: Partial<VersionContent> = {}) {
  const content: VersionContent = {
    doc: {
      translations: {
        ar: {
          title,
          description: "وصف",
          summary: "جملة أولى. جملة ثانية.",
          keyTakeaways: ["نقطة"],
          sections: [{ id: "one", heading: "سؤال؟", blocks: [] }],
        },
      },
    },
    locales: ["ar"],
    coverAssetId: null,
    mediaIds: [],
    references: [TEST_REFERENCE],
    ...change,
  };
  return content;
}

export function personInput(change: Partial<PersonInput> = {}): PersonInput {
  return {
    slug: `coach-${suffix()}`,
    name: { ar: "مراجع الاختبار", en: "Test Reviewer" },
    role: { ar: "مدرب", en: "Coach" },
    credentials: { ar: "شهادة اختبار", en: "Test certificate" },
    bio: { ar: "", en: "" },
    photoAssetId: null,
    canAuthor: false,
    canReview: true,
    active: true,
    consent: true,
    staffUserId: null,
    ...change,
  };
}

export async function createTestPerson(
  db: Db,
  clubId: string,
  managerId: string,
  change: Partial<PersonInput> = {},
): Promise<string> {
  const created = await createPerson(db, {
    clubId,
    staffId: managerId,
    person: personInput(change),
    now: new Date(),
  });
  if (!created.ok) {
    throw created.error;
  }
  return created.value;
}

/** حساب محرر مربوط بشخص مراجع نشط موافق: من يوقّع المراجعة. */
export async function createTestReviewer(
  db: Db,
  clubId: string,
  managerId: string,
  change: Partial<PersonInput> = {},
): Promise<{ readonly staff: TestStaff; readonly personId: string }> {
  const staff = await createTestStaff(db, clubId, { role: "editor" });
  const personId = await createTestPerson(db, clubId, managerId, {
    staffUserId: staff.id,
    ...change,
  });
  return { staff, personId };
}

export async function createTestArticle(
  db: Db,
  clubId: string,
  staffId: string,
  options: {
    readonly slug?: string;
    readonly topic?: BlogTopic;
    readonly content?: VersionContent;
  } = {},
): Promise<string> {
  const created = await createBlogArticle(db, {
    clubId,
    staffId,
    slug: options.slug ?? `article-${suffix()}`,
    topic: options.topic ?? "training",
    authorId: null,
    content: options.content ?? blogContent(),
    now: new Date(),
  });
  if (!created.ok) {
    throw created.error;
  }
  return created.value;
}
