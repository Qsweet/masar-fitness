import { BLOG_TOPICS, type BlogTopic } from "@masar/domain";
import type { Dictionary } from "@/i18n/dictionaries";

/**
 * موضوعات المدونة بترتيب عرضها في الفهرس: المصدر الواحد في المجال (`BLOG_TOPICS`)، فالقاعدة وبوابة النشر
 * والموقع على القائمة نفسها. اسم كل موضوع ووصفه في القاموس (`blog.topics`).
 */
export const TOPIC_IDS = BLOG_TOPICS;
export type TopicId = BlogTopic;

export function topicText(dictionary: Dictionary, topic: TopicId): { label: string; lead: string } {
  return dictionary.blog.topics[topic];
}
