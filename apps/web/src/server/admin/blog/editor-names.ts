/** أسماء حقول محرر المقال (القرار 121): يستوردها مكوّن المحرر في المتصفح بلا المخطط. */
export const EDITOR_FIELDS = {
  id: "id",
  lockToken: "lockToken",
  locale: "locale",
  topic: "topic",
  authorId: "authorId",
  title: "title",
  metaTitle: "metaTitle",
  description: "description",
  summary: "summary",
  takeaways: "takeaways",
  coverId: "coverId",
  coverAlt: "coverAlt",
  /** «1» بعد عملية بنيوية لم تُحفظ: شريط الحفظ يبقى ظاهرًا */
  structure: "structure",
} as const;
