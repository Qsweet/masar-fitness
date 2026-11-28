/**
 * سمة الظهور عند التمرير (القرار 112): العنصر يحمل `data-reveal` بنوعه، ووحدة واحدة في المتصفح
 * (`reveal.ts`) تقرر متى يظهر. لا أصناف حركة في المكوّنات ولا أنماط مضمّنة: الحركة كلها من رموز
 * `globals.css` وقواعد `motion.css`.
 * - `fade-up`: العنصر نفسه يصعد ويظهر (رؤوس الأقسام والكتل).
 * - `fade`: ظهور بلا إزاحة (الجداول والعناصر العريضة).
 * - `stagger`: أبناء الحاوية المباشرون يظهرون متتابعين (شبكات البطاقات).
 */
export type RevealVariant = "fade-up" | "fade" | "stagger";

export const REVEAL_ATTRIBUTE = "data-reveal";

export function revealProps(variant: RevealVariant = "fade-up"): { "data-reveal": RevealVariant } {
  return { [REVEAL_ATTRIBUTE]: variant };
}
