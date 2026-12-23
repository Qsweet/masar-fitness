import type { ArticleTranslation, Block } from "./types";

/**
 * ما يُربط به المقال (القرار 151): الاشتراكات (كلها أو باقة بعينها)، أو برنامج من برامج النادي، أو منصة
 * يلا ستارت. الاسم والسعر والعرض من الكتالوج واللوحة لحظة العرض؛ المقال يحفظ الوجهة وحدها.
 */
export const RECOMMENDATION_KINDS = [
  "memberships",
  "personalTraining",
  "swimming",
  "rehab",
  "online",
] as const;
export type RecommendationKind = (typeof RECOMMENDATION_KINDS)[number];

export interface RecommendationTarget {
  readonly kind: RecommendationKind;
  /** معرّف باقة بعينها (مع `memberships` وحدها)؛ غير معروضة للبيع؟ تُعرض الأوفر مكانها */
  readonly plan?: string | undefined;
}

const DEFAULT_TARGET: RecommendationTarget = { kind: "memberships" };

function isRecommendation(
  block: Block,
): block is Extract<Block, { readonly type: "recommendation" }> {
  return block.type === "recommendation";
}

/** وجهة المقال: كتلة التوصية في نصه، وإلا الاشتراكات. تتبعها التوصية في آخر المقال. */
export function articleTarget(translation: ArticleTranslation): RecommendationTarget {
  return (
    translation.sections.flatMap((section) => section.blocks).find(isRecommendation) ??
    DEFAULT_TARGET
  );
}
