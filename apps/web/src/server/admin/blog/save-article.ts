import "server-only";
import {
  createBlogArticle,
  listPeople,
  saveBlogVersion,
  type AdminArticleRecord,
  type ReferenceInput,
} from "@masar/db";
import { err, isBlogTopic, ok, singleLine, type Result } from "@masar/domain";
import {
  articleDocSchema,
  DESCRIPTION_MAX,
  SLUG_PATTERN,
  TITLE_MAX,
  type ArticleDoc,
} from "@/content/blog/schema";
import { getDb } from "../../db";
import { failureOf, formFailure, type FormFailure, type FormValues } from "../field-form";
import { isUuid } from "../form";
import type { StaffContext } from "../session";
import { loadAdminArticle, type AdminArticle } from "./article-view";
import { docLocales, docMediaIds, parseEditor } from "./editor-form";
import { textToSegments } from "./segments";

/**
 * حفظ نسخة جديدة من المحرر (القرار 121): تحقق كامل من اللغة المحررة، ثم الكتابة بالقفل المتفائل. المراجع
 * تنتقل كما هي من النسخة الحالية (لها صفحتها)، فما تحقق منه يبقى محققًا.
 */
export type SaveOutcome = Result<{ readonly id: string }, FormFailure>;

export function referencesOf(record: AdminArticleRecord): ReferenceInput[] {
  return record.current.references.map((reference) => ({
    url: reference.url,
    title: reference.title,
    publisher: reference.publisher,
    year: reference.year,
    lang: reference.lang,
    accessedOn: reference.accessedOn,
    excerpt: reference.excerpt,
  }));
}

export function versionContent(doc: ArticleDoc, references: readonly ReferenceInput[]) {
  return {
    doc,
    locales: docLocales(doc),
    coverAssetId:
      doc.translations.ar?.cover?.assetId ?? doc.translations.en?.cover?.assetId ?? null,
    mediaIds: docMediaIds(doc),
    references,
  };
}

async function authorIds(clubId: string): Promise<Set<string>> {
  const people = await listPeople(getDb(), clubId);
  return new Set(people.filter((person) => person.canAuthor).map((person) => person.id));
}

/** المقال المحرَّر من نادي الموظف بنص نسخته الحالية، أو سبب رفض الحفظ. */
export async function editableArticle(
  clubId: string,
  values: FormValues,
): Promise<Result<{ readonly article: AdminArticle; readonly doc: ArticleDoc }, FormFailure>> {
  const id = values.id ?? "";
  const article = isUuid(id) ? await loadAdminArticle(clubId, id) : null;
  if (article === null) {
    return err(formFailure("blog.not_found"));
  }
  return article.doc === null
    ? err(formFailure("blog.editor.block_invalid"))
    : ok({ article, doc: article.doc });
}

export async function saveArticle(
  context: StaffContext,
  values: FormValues,
  now: Date,
): Promise<SaveOutcome> {
  const { clubId, id: staffId } = context.staff;
  const editable = await editableArticle(clubId, values);
  if (!editable.ok) {
    return editable;
  }
  const { article, doc: current } = editable.value;
  const id = article.record.id;
  const parsed = parseEditor(values, current, { authorIds: await authorIds(clubId) });
  if (!parsed.ok) {
    return err(
      parsed.formError === undefined ? failureOf(parsed.issues) : formFailure(parsed.formError),
    );
  }
  const saved = await saveBlogVersion(getDb(), {
    clubId,
    staffId,
    articleId: id,
    lockToken: values.lockToken ?? "",
    topic: parsed.value.topic,
    authorId: parsed.value.authorId,
    content: versionContent(parsed.value.doc, referencesOf(article.record)),
    now,
  });
  return saved.ok ? ok({ id }) : err(failureOf(saved.error));
}

/** حقول إنشاء المقال: المعرّف والموضوع والعنوان والوصف والقسم الأول. */
export const CREATE_FIELDS = [
  "slug",
  "topic",
  "title",
  "description",
  "heading",
  "paragraph",
] as const;

function createIssues(values: FormValues) {
  const required = CREATE_FIELDS.filter((name) => singleLine(values[name] ?? "") === "");
  const issues = required.map((field) => ({ field, reason: "blog.editor.required" }));
  const slug = singleLine(values.slug ?? "");
  if (slug !== "" && !SLUG_PATTERN.test(slug)) {
    issues.push({ field: "slug", reason: "blog.slug_invalid" });
  }
  if ((values.description ?? "").length > DESCRIPTION_MAX) {
    issues.push({ field: "description", reason: "blog.editor.too_long" });
  }
  if ((values.title ?? "").length > TITLE_MAX) {
    issues.push({ field: "title", reason: "blog.editor.too_long" });
  }
  return issues;
}

function firstDraft(values: FormValues): ArticleDoc | null {
  const paragraph = values.paragraph ?? "";
  const doc = {
    translations: {
      ar: {
        title: singleLine(values.title ?? ""),
        description: singleLine(values.description ?? ""),
        keyTakeaways: [],
        sections: [
          {
            id: "intro",
            heading: singleLine(values.heading ?? ""),
            blocks: [{ type: "paragraph", segments: textToSegments(paragraph) }],
          },
        ],
      },
    },
  };
  const parsed = articleDocSchema.safeParse(doc);
  return parsed.success ? parsed.data : null;
}

/** مقال جديد مسودةً بعنوانه ووصفه وقسمه الأول؛ الشكل كله بمخطط النسخة نفسه. */
export async function createArticle(
  context: StaffContext,
  values: FormValues,
  now: Date,
): Promise<SaveOutcome> {
  const issues = createIssues(values);
  const topic = values.topic ?? "";
  if (issues.length > 0 || !isBlogTopic(topic)) {
    return err(
      failureOf(
        isBlogTopic(topic)
          ? issues
          : [...issues, { field: "topic", reason: "blog.editor.required" }],
      ),
    );
  }
  const doc = firstDraft(values);
  if (doc === null) {
    return err(formFailure("blog.editor.block_invalid"));
  }
  const created = await createBlogArticle(getDb(), {
    clubId: context.staff.clubId,
    staffId: context.staff.id,
    slug: singleLine(values.slug ?? ""),
    topic,
    authorId: null,
    content: versionContent(doc, []),
    now,
  });
  return created.ok ? ok({ id: created.value }) : err(failureOf(created.error));
}
