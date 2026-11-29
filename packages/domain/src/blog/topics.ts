/**
 * موضوعات المدونة بترتيب عرضها في الفهرس (PRODUCT_SPEC §7): قرار الاشتراك أولًا، ثم التمرين والاستشفاء
 * والتغذية. اسم كل موضوع ووصفه في قاموس الموقع (`blog.topics`).
 */
export const BLOG_TOPICS = ["choosing", "training", "recovery", "nutrition"] as const;
export type BlogTopic = (typeof BLOG_TOPICS)[number];

/**
 * الموضوعات الصحية (القرار 122): التمرين والاستشفاء والتغذية تقول شيئًا عن جسم القارئ، فلا تُنشر بلا
 * مرجع واحد على الأقل تحقق منه إنسان. اختيار الاشتراك قرار شراء لا ادعاء صحي.
 */
const HEALTH_TOPICS: ReadonlySet<BlogTopic> = new Set(["training", "recovery", "nutrition"]);

export function isBlogTopic(value: unknown): value is BlogTopic {
  return BLOG_TOPICS.some((topic) => topic === value);
}

export function isHealthTopic(topic: BlogTopic): boolean {
  return HEALTH_TOPICS.has(topic);
}
