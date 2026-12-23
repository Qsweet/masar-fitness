/**
 * موضوعات المدونة بترتيب عرضها في الفهرس (PRODUCT_SPEC §7، القرار 150): قرار الاشتراك أولًا، ثم التمرين
 * والسباحة والاستشفاء والتغذية، ثم التدريب أونلاين (يلا ستارت). اسم كل موضوع ووصفه في قاموس الموقع (`blog.topics`).
 */
export const BLOG_TOPICS = [
  "choosing",
  "training",
  "swimming",
  "recovery",
  "nutrition",
  "online",
] as const;
export type BlogTopic = (typeof BLOG_TOPICS)[number];

/**
 * الموضوعات الصحية (القرار 122): كل ما عدا اختيار الاشتراك يقول شيئًا عن جسم القارئ، فلا تُنشر بلا
 * مرجع واحد على الأقل تحقق منه إنسان. اختيار الاشتراك قرار شراء لا ادعاء صحي.
 */
const HEALTH_TOPICS: ReadonlySet<BlogTopic> = new Set([
  "training",
  "swimming",
  "recovery",
  "nutrition",
  "online",
]);

export function isBlogTopic(value: unknown): value is BlogTopic {
  return BLOG_TOPICS.some((topic) => topic === value);
}

export function isHealthTopic(topic: BlogTopic): boolean {
  return HEALTH_TOPICS.has(topic);
}
