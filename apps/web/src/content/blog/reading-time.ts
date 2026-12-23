import type { Locale } from "@/i18n/locales";
import { onBlock, type BlockHandlers } from "./block-dispatch";
import type { ArticleTranslation, Block } from "./types";

/**
 * سرعة القراءة بالكلمة في الدقيقة من دراسة IReST: Trauzettel-Klosinski S, Dietz K. Standardized
 * Assessment of Reading Performance: The New International Reading Speed Texts IReST.
 * Invest Ophthalmol Vis Sci 2012;53(9):5452–5461, doi:10.1167/iovs.11-8284 (PMID 22661485).
 * الجدول 2: العربية 138 (انحراف معياري 20)، والإنجليزية 228 (30) كلمة في الدقيقة، لقرّاء بلغتهم الأم
 * سليمي البصر بين 18 و35 سنة (25 لكل لغة). القراءة فيها **جهرية** (بصوت مرتفع) لا صامتة.
 * [افتراض] نستعملها تقديرًا محافظًا لوقت القراءة الصامتة، على أن الصامتة لا تكون أبطأ منها. تقدير للقارئ لا وعد.
 */
const WORDS_PER_MINUTE: Readonly<Record<Locale, number>> = { ar: 138, en: 228 };

/** كلمات كل كتلة يقرؤها الزائر؛ الصورة والتوصية بلا كلمات تُقرأ في النص. */
const BLOCK_TEXT: BlockHandlers<string[]> = {
  paragraph: (block) => block.segments.map((segment) => segment.text),
  list: (block) => [...block.items],
  steps: (block) => [...block.items],
  table: (block) => [block.caption ?? "", ...block.head, ...block.rows.flat()],
  note: (block) => [block.title, block.text],
  recommendation: () => [],
  quote: (block) => [block.text, block.cite ?? ""],
  faq: (block) => [block.question, block.answer],
  image: () => [],
};

function blockText(block: Block): string[] {
  return onBlock(block, BLOCK_TEXT);
}

export function countWords(text: string): number {
  return text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

/** كل النص الذي يقرؤه الزائر في جسم المقال: الخلاصة والنقاط والأقسام. */
function articleText(translation: ArticleTranslation): string {
  return [
    translation.summary ?? "",
    ...translation.keyTakeaways,
    ...translation.sections.flatMap((section) => [
      section.heading,
      ...section.blocks.flatMap(blockText),
    ]),
  ].join(" ");
}

/** كلمات جسم المقال: `wordCount` في البيانات المنظَّمة. */
export function articleWords(translation: ArticleTranslation): number {
  return countWords(articleText(translation));
}

/** دقائق القراءة التقريبية، مقرَّبة للأعلى ودقيقة واحدة على الأقل. تُحسب على الخادم. */
export function readingMinutes(translation: ArticleTranslation, locale: Locale): number {
  return Math.max(1, Math.ceil(articleWords(translation) / WORDS_PER_MINUTE[locale]));
}
