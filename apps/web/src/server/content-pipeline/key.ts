import "server-only";

/**
 * هل ضُبط مفتاح Anthropic على الخادم؟ فحص وجود فقط (القرار 125): القيمة لا تُقرأ ولا تُحفظ ولا تُعرض، ولا
 * نداء لأي واجهة في هذه المرحلة. الخط نفسه وتحقق صيغة المفتاح عند الإقلاع في المرحلة التالية.
 */
export function pipelineKeyConfigured(): boolean {
  const value = process.env.ANTHROPIC_API_KEY;
  return value !== undefined && value.trim() !== "";
}
