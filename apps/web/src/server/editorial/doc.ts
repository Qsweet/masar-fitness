import { SLUG_PATTERN, type ArticleDoc } from "@/content/blog/schema";
import { textToSegments } from "../admin/blog/segments";
import type { ModelArticle, ModelBlock, ModelTranslation } from "./schemas";

/**
 * المقال بين المراحل بشكل النموذج (فقرة نصًّا بروابط وإحالات)، ويتحول مرة واحدة في البوابة إلى نسخة
 * المقال (`ArticleDoc`) بمقاطعها، بمحلّل المحرر نفسه. الإحالات [n] تُعدّ هنا: المحرر اللغوي لا يغيّرها.
 */
type DocTranslation = NonNullable<ArticleDoc["translations"]["ar"]>;
export type Cover = NonNullable<DocTranslation["cover"]>;
type DocBlock = DocTranslation["sections"][number]["blocks"][number];

function blockOf(block: ModelBlock): DocBlock {
  switch (block.type) {
    case "paragraph":
      return { type: "paragraph", segments: textToSegments(block.text) };
    case "table":
      return {
        type: "table",
        head: block.head,
        rows: block.rows,
        ...(block.caption === null ? {} : { caption: block.caption }),
      };
    case "quote":
      return { type: "quote", text: block.text, ...(block.cite === null ? {} : { cite: block.cite }) };
    case "recommendation":
      return { type: "recommendation", kind: "memberships" };
    default:
      return block;
  }
}

/** معرّف قسم صالح وفريد، وإلا `section-<n>`. */
function sectionIds(translation: ModelTranslation): string[] {
  const seen = new Set<string>();
  return translation.sections.map((section, index) => {
    const id = SLUG_PATTERN.test(section.id) && !seen.has(section.id) ? section.id : `section-${String(index + 1)}`;
    seen.add(id);
    return id;
  });
}

function translationDoc(translation: ModelTranslation, cover: Cover | null): DocTranslation {
  const ids = sectionIds(translation);
  return {
    title: translation.title,
    ...(translation.metaTitle === null || translation.metaTitle.trim() === ""
      ? {}
      : { metaTitle: translation.metaTitle }),
    description: translation.description,
    summary: translation.summary,
    keyTakeaways: [...new Set(translation.keyTakeaways)],
    sections: translation.sections.map((section, index) => ({
      id: ids[index] ?? section.id,
      heading: section.heading,
      blocks: section.blocks.map(blockOf),
    })),
    ...(cover === null ? {} : { cover }),
  };
}

/** نسخة المقال بالعربية، والإنجليزية حين طُلبت وكُتبت. الغلاف للعربية بنصه البديل العربي. */
export function articleDoc(article: ModelArticle, includeEnglish: boolean, cover: Cover | null) {
  const en = includeEnglish && article.en !== null ? translationDoc(article.en, null) : undefined;
  return {
    translations: {
      ar: translationDoc(article.ar, cover),
      ...(en === undefined ? {} : { en }),
    },
  };
}

const CITATION = /\[(\d{1,2})\](?!\()/gu;

function blockTexts(block: ModelBlock): string[] {
  switch (block.type) {
    case "paragraph":
    case "note":
      return [block.text];
    case "list":
    case "steps":
      return block.items;
    case "table":
      return [...block.head, ...block.rows.flat()];
    case "quote":
      return [block.text];
    case "faq":
      return [block.question, block.answer];
    default:
      return [];
  }
}

function translationTexts(translation: ModelTranslation): string[] {
  return [
    translation.summary,
    ...translation.keyTakeaways,
    ...translation.sections.flatMap((section) => section.blocks.flatMap(blockTexts)),
  ];
}

/** أرقام الإحالات في المقال مرتبة (مع التكرار): بصمة الادعاءات. */
export function citations(article: ModelArticle): number[] {
  const texts = [
    ...translationTexts(article.ar),
    ...(article.en === null ? [] : translationTexts(article.en)),
  ];
  return texts
    .flatMap((text) => [...text.matchAll(CITATION)].map((match) => Number(match[1])))
    .sort((a, b) => a - b);
}

export function sameCitations(before: ModelArticle, after: ModelArticle): boolean {
  return citations(before).join(",") === citations(after).join(",");
}

/** هل كل إحالة إلى مرجع موجود (1..عدد المراجع)؟ */
export function citationsInRange(article: ModelArticle, references: number): boolean {
  return citations(article).every((n) => n >= 1 && n <= references);
}

/** يضيف تنبيه «استشر مختصًا» في آخر قسم قبل الأسئلة الشائعة، ما لم يكن موجودًا. */
export function withConsultNote(
  translation: ModelTranslation,
  note: { readonly title: string; readonly text: string },
): ModelTranslation {
  const present = translation.sections.some((section) =>
    section.blocks.some((block) => block.type === "note" && block.title === note.title),
  );
  if (present) {
    return translation;
  }
  const faqIndex = translation.sections.findIndex((section) => section.id === "faq");
  const target = faqIndex > 0 ? faqIndex - 1 : translation.sections.length - 1;
  return {
    ...translation,
    sections: translation.sections.map((section, index) =>
      index === target
        ? { ...section, blocks: [...section.blocks, { type: "note", title: note.title, text: note.text }] }
        : section,
    ),
  };
}
