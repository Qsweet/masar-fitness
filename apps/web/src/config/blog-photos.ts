import type { TopicId } from "@/content/blog/topics";
import type { PhotoKey } from "./photos";

/**
 * صور البطاقات من صور النادي حسب الموضوع، بالتناوب داخل الموضوع الواحد حتى لا تتكرر صورة متجاورة.
 * الصورة زخرفية (alt فارغ): لا تضيف معلومة عن المقال، والعنوان بجانبها.
 */
const TOPIC_PHOTOS: Readonly<Record<TopicId, readonly [PhotoKey, ...PhotoKey[]]>> = {
  choosing: ["trainerPortrait", "dumbbellRacks", "legPress"],
  training: ["functionalZone", "benchRow", "functionalSquat", "machinesTurf", "coachFloor"],
  swimming: ["pool", "coachTalk", "agilityFloor"],
  recovery: ["sauna", "pool", "consultation", "machinesTurf"],
  nutrition: ["functionalPress", "latPulldown", "dumbbellRacks", "coachTalk"],
  online: ["functionalFront", "consultation", "agilityFloor"],
};

export function topicPhoto(topic: TopicId, index = 0): PhotoKey {
  const photos = TOPIC_PHOTOS[topic];
  return photos[index % photos.length] ?? photos[0];
}
