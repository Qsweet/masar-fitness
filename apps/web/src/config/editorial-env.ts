/**
 * مفتاح Anthropic من البيئة (القرار 136): يُفحص شكله عند الإقلاع ولا تُطبع قيمته في أي رسالة. وحدة
 * بلا اعتماديات يقرؤها محلل البيئة وأمر الخط معًا.
 */

/** مفاتيح Anthropic تبدأ بـ`sk-ant-` ثم محارف آمنة. شكل لا تحقق: الواجهة تحكم بصلاحيته. */
const ANTHROPIC_KEY_SHAPE = /^sk-ant-[A-Za-z0-9_-]{20,200}$/;

export function isAnthropicKey(value: string): boolean {
  return ANTHROPIC_KEY_SHAPE.test(value);
}

export const EDITORIAL_MODEL_MODES = ["live", "fake"] as const;
export type EditorialModelMode = (typeof EDITORIAL_MODEL_MODES)[number];
